import { NextResponse } from "next/server";
import zipcodes from "zipcodes";
import { routingProvider, BASE_LOCATION, isValidMACoordinate } from "@/lib/maps";
import { getSettings, DEFAULT_SETTINGS } from "@/lib/settings";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const zip = searchParams.get("zip")?.trim();
    const latParam = searchParams.get("lat");
    const lngParam = searchParams.get("lng");
    const originLatParam = searchParams.get("originLat");
    const originLngParam = searchParams.get("originLng");

    if (!zip && (!latParam || !lngParam)) {
      return NextResponse.json(
        { error: "Missing ZIP code or coordinates" },
        { status: 400 },
      );
    }

    const settings = await getSettings();
    const FREE_MILES = 0; // Business policy: $2/mile from mile 1 (0 free miles)
    const COST_PER_MILE =
      parseFloat(settings.travelFeePerMile || DEFAULT_SETTINGS.travelFeePerMile) ||
      2.0;

    let destLat = latParam ? parseFloat(latParam) : null;
    let destLng = lngParam ? parseFloat(lngParam) : null;
    let destCity = "Selected Location";
    let destState = "MA";
    const destZip = zip || "";

    const effectiveOriginLat = originLatParam
      ? parseFloat(originLatParam)
      : BASE_LOCATION.lat;
    const effectiveOriginLng = originLngParam
      ? parseFloat(originLngParam)
      : BASE_LOCATION.lng;

    if (zip) {
      const lookup = zipcodes.lookup(zip);
      if (lookup) {
        if (destLat === null || Number.isNaN(destLat)) destLat = lookup.latitude;
        if (destLng === null || Number.isNaN(destLng)) destLng = lookup.longitude;
        destCity = lookup.city;
        destState = lookup.state;
      } else if (destLat === null || destLng === null) {
        return NextResponse.json(
          { error: "Invalid ZIP code and no coordinates provided" },
          { status: 404 },
        );
      }
    }

    if (
      destLat === null ||
      destLng === null ||
      Number.isNaN(destLat) ||
      Number.isNaN(destLng) ||
      !isValidMACoordinate(destLat, destLng) ||
      !isValidMACoordinate(effectiveOriginLat, effectiveOriginLng)
    ) {
      return NextResponse.json(
        { error: "Location coordinates are outside our Massachusetts service area" },
        { status: 400 },
      );
    }

    const rawMiles = await routingProvider.getDrivingDistanceMiles(
      effectiveOriginLat,
      effectiveOriginLng,
      destLat,
      destLng,
    );
    const distanceMiles = Math.round(Math.min(rawMiles, 200) * 10) / 10;
    const fee = Math.max(0, distanceMiles - FREE_MILES) * COST_PER_MILE;

    return NextResponse.json({
      zip: destZip,
      city: destCity,
      state: destState,
      distance: distanceMiles,
      fee: Number(fee.toFixed(2)),
      freeMiles: FREE_MILES,
      costPerMile: COST_PER_MILE,
      method: "osrm-driving-route",
    });
  } catch (err) {
    console.error("[Distance API Error]", err);
    return NextResponse.json(
      { error: "Failed to calculate driving distance" },
      { status: 500 },
    );
  }
}
