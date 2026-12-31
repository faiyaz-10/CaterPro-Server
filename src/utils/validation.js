import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier.');
export const packageSchema = z.object({
  name: z.string().trim().min(3).max(90),
  description: z.string().trim().min(20).max(1200),
  categoryId: objectIdSchema,
  image: z.string().url().max(1000),
  pricePerPerson: z.number().positive().max(1_000_000),
  minGuests: z.number().int().min(1).max(100_000),
  menuItems: z.array(z.object({
    id: z.string().optional(),
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().min(5).max(300),
    category: z.enum(['Appetizer', 'Main Course', 'Dessert', 'Beverage', 'Side']),
    image: z.string().url().optional().or(z.literal('')),
  })).min(1).max(40),
  additionalInfo: z.string().max(1000).optional().default(''),
  status: z.enum(['published', 'draft']).optional().default('published'),
});

export const bookingSchema = z.object({
  packageId: objectIdSchema,
  eventType: z.string().trim().min(2).max(80),
  eventDate: z.string().datetime(),
  location: z.string().trim().min(5).max(300),
  guestCount: z.number().int().min(1).max(100_000),
  specialInstructions: z.string().max(1200).optional().default(''),
});

export function parseOrThrow(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const error = new Error(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
    error.statusCode = 400;
    throw error;
  }
  return parsed.data;
}
