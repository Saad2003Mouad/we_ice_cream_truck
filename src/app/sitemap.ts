import { MetadataRoute } from "next";
import { BUSINESS_CONFIG } from "@/lib/config";
import { getAllServices } from "@/lib/services-data";
import { MASSACHUSETTS_CITIES } from "@/lib/cities-data";
import { menuItems } from "@/data/menu";
import { prisma } from "@/lib/prisma";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = BUSINESS_CONFIG.domain;
  const now = new Date();

  // Static routes (excluding non-existent 404 paths & auth-gated routes)
  const staticPaths = [
    { path: "", priority: 1.0, freq: "weekly" as const },
    { path: "/packages", priority: 0.9, freq: "weekly" as const },
    { path: "/book", priority: 0.9, freq: "weekly" as const },
    { path: "/get-a-quote", priority: 0.85, freq: "weekly" as const },
    { path: "/menu", priority: 0.85, freq: "weekly" as const },
    { path: "/occasions", priority: 0.85, freq: "weekly" as const },
    { path: "/cities", priority: 0.85, freq: "weekly" as const },
    { path: "/blog", priority: 0.8, freq: "weekly" as const },
    { path: "/about", priority: 0.75, freq: "monthly" as const },
    { path: "/contact", priority: 0.8, freq: "monthly" as const },
    { path: "/privacy-policy", priority: 0.3, freq: "yearly" as const },
    { path: "/terms-of-service", priority: 0.3, freq: "yearly" as const },
  ];

  const routes = staticPaths.map((r) => ({
    url: `${baseUrl}${r.path}`,
    lastModified: now,
    changeFrequency: r.freq,
    priority: r.priority,
  }));

  // Dynamic Occasions / Services
  const services = getAllServices().map((service) => ({
    url: `${baseUrl}/occasions/${service.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.8,
  }));

  // Dynamic Menu items
  const menuUrls = menuItems.map((item) => ({
    url: `${baseUrl}/menu/${item.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.65,
  }));

  // Dynamic City landing pages
  const cities = MASSACHUSETTS_CITIES.map((city) => ({
    url: `${baseUrl}/cities/${city.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: city.isTopCity ? 0.8 : 0.6,
  }));

  // Dynamic Published Blog posts from database
  let blogUrls: MetadataRoute.Sitemap = [];
  try {
    const posts = await prisma.post.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      select: { slug: true, updatedAt: true, publishedAt: true },
    });
    blogUrls = posts.map((post) => ({
      url: `${baseUrl}/blog/${post.slug}`,
      lastModified: post.updatedAt || post.publishedAt || now,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.warn("[Sitemap] Could not fetch dynamic blog posts:", err);
  }

  return [...routes, ...services, ...menuUrls, ...cities, ...blogUrls];
}
