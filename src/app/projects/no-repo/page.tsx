import type { Metadata } from "next";
import type { SearchParams } from "@/lib/search-params";
import { ProjectPage, projectMetadata } from "../project-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return projectMetadata(null);
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <ProjectPage repo={null} searchParams={searchParams} />;
}
