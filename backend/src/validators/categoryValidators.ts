import { z } from "zod";

export const categorySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  imageUrl: z
    .string()
    .url()
    .optional()
    .nullable()
    .transform((v) => (v ? v : undefined)),
});

export const categoryReorderSchema = z.object({
  branchId: z.string().regex(/^[a-f0-9]{24}$/i),
  categoryIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).refine(ids => new Set(ids).size === ids.length, "Duplicate category IDs"),
});
