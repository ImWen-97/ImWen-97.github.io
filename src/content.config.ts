import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/BlogPosts" }),
  schema: z.object({
    title: z.string(),
    date: z.string(),
    excerpt: z.string().optional(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    pinned: z.boolean().default(false),
  }),
});

// Summaries use the same Markdown renderer as blog posts. Records link by stable IDs.
const researchNotes = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/ResearchNotes" }),
  schema: z.object({ title: z.string().optional() }).passthrough(),
});
const researchStages = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/ResearchStages" }),
  schema: z.object({ title: z.string().optional() }).passthrough(),
});

const researchProjects = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/ResearchProjects" }),
  schema: z.object({ title: z.string().optional() }).passthrough(),
});
export const collections = { blog, researchNotes, researchStages, researchProjects };
