import type { Metadata } from "next";
import {
  ProjectPage,
  projectMetadata,
  type SearchParams,
} from "../project-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return projectMetadata(null);
}

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <ProjectPage repo={null} searchParams={searchParams} />;
}
