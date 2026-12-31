import { z } from 'zod';
import { isValidDateString, isValidTimeZone } from '../lib/date.js';

export const dateStringSchema = z
  .string()
  .refine(isValidDateString, { message: 'Date must be a valid YYYY-MM-DD calendar date.' });

export const mealTypeSchema = z.enum(['breakfast', 'lunch', 'snacks', 'dinner', 'custom']);

export const unitSchema = z.enum([
  'g',
  'ml',
  'piece',
  'bowl',
  'cup',
  'tbsp',
  'tsp',
  'serving',
  'plate',
  'glass',
  'custom',
]);

export const biologicalSexSchema = z.enum(['male', 'female', 'unspecified']);

export const activityLevelSchema = z.enum([
  'sedentary',
  'light',
  'moderate',
  'active',
  'very_active',
]);

export const goalPaceSchema = z.enum([
  'lose_slow',
  'lose_moderate',
  'maintain',
  'gain_slow',
  'gain_moderate',
]);

export const activityTypeSchema = z.enum([
  'walking',
  'running',
  'cycling',
  'gym',
  'resistance_training',
  'yoga',
  'swimming',
  'custom',
]);

export const intensitySchema = z.enum(['low', 'moderate', 'high']);

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  dateOfBirth: dateStringSchema.nullable().optional(),
  heightCm: z.number().min(80).max(260).nullable().optional(),
  sexForBmr: biologicalSexSchema.optional(),
  timezone: z
    .string()
    .refine(isValidTimeZone, { message: 'Invalid IANA timezone identifier.' })
    .optional(),
  preferredUnits: z.enum(['metric', 'imperial']).optional(),
  dietaryPreference: z
    .enum(['veg', 'non_veg', 'eggetarian', 'vegan', 'jain', 'other'])
    .optional(),
  stepTarget: z.number().int().min(1000).max(50000).nullable().optional(),
  waterGoalMl: z.number().int().min(500).max(10000).optional(),
  language: z.enum(['en', 'hi', 'hinglish']).optional(),
  separateExerciseMode: z.boolean().optional(),
  baselineBurnMode: z.enum(['conservative', 'standard']).optional(),
  retainMealPhotos: z.boolean().optional(),
  quietHoursStart: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  quietHoursEnd: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  notificationsEnabled: z.boolean().optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
});

export const goalUpsertSchema = z.object({
  startWeightKg: z.number().min(25).max(350),
  targetWeightKg: z.number().min(25).max(350),
  pace: goalPaceSchema.default('maintain'),
  activityLevel: activityLevelSchema.default('sedentary'),
  calorieTarget: z.number().int().min(800).max(8000).optional(),
  proteinTargetG: z.number().int().min(20).max(400).optional(),
  carbsTargetG: z.number().int().min(20).max(900).optional(),
  fatTargetG: z.number().int().min(15).max(300).optional(),
  fibreTargetG: z.number().int().min(10).max(100).optional(),
  autoCalculate: z.boolean().optional().default(true),
});

export const foodItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().max(100).nullable().optional(),
  servingSize: z.number().positive().max(5000).default(1),
  servingUnit: unitSchema.default('serving'),
  kcal: z.number().min(0).max(10000),
  proteinG: z.number().min(0).max(500).default(0),
  carbsG: z.number().min(0).max(1000).default(0),
  fatG: z.number().min(0).max(500).default(0),
  fibreG: z.number().min(0).max(200).default(0),
  source: z.string().trim().max(80).default('user_custom'),
  isFavourite: z.boolean().optional().default(false),
});

export const recipeIngredientInputSchema = z.object({
  foodItemId: z.string().uuid(),
  quantity: z.number().positive().max(1000),
  unit: unitSchema.default('serving'),
});

export const recipeSchema = z.object({
  name: z.string().trim().min(1).max(160),
  servings: z.number().positive().max(100).default(1),
  instructions: z.string().max(3000).nullable().optional(),
  ingredients: z.array(recipeIngredientInputSchema).min(1).max(50),
});

export const mealItemInputSchema = z.object({
  foodItemId: z.string().uuid().nullable().optional(),
  foodNameSnapshot: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(5000).default(1),
  unit: z.string().trim().min(1).max(40).default('serving'),
  preparationMethod: z.string().trim().max(120).nullable().optional(),
  kcal: z.number().min(0).max(10000),
  proteinG: z.number().min(0).max(500).default(0),
  carbsG: z.number().min(0).max(1000).default(0),
  fatG: z.number().min(0).max(500).default(0),
  fibreG: z.number().min(0).max(200).default(0),
  estimateMetadata: z.record(z.unknown()).nullable().optional(),
});

export const createMealSchema = z.object({
  localDate: dateStringSchema,
  loggedAt: z.string().datetime().optional(),
  mealType: mealTypeSchema,
  inputMethod: z.enum(['manual', 'text_ai', 'voice_ai', 'photo_ai', 'recipe', 'duplicate']).default('manual'),
  note: z.string().max(500).nullable().optional(),
  status: z.enum(['draft', 'confirmed']).default('confirmed'),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  photoPath: z.string().max(500).nullable().optional(),
  items: z.array(mealItemInputSchema).min(1).max(50),
});

export const updateMealSchema = z.object({
  localDate: dateStringSchema.optional(),
  loggedAt: z.string().datetime().optional(),
  mealType: mealTypeSchema.optional(),
  note: z.string().max(500).nullable().optional(),
  items: z.array(mealItemInputSchema).min(1).max(50).optional(),
});

export const confirmMealSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  items: z.array(mealItemInputSchema).min(1).max(50).optional(),
  mealType: mealTypeSchema.optional(),
  localDate: dateStringSchema.optional(),
  note: z.string().max(500).nullable().optional(),
});

export const activitySchema = z.object({
  localDate: dateStringSchema.optional(),
  startedAt: z.string().datetime().optional(),
  activityType: activityTypeSchema,
  customLabel: z.string().trim().max(100).nullable().optional(),
  durationMinutes: z.number().positive().max(1440),
  distanceKm: z.number().min(0).max(500).nullable().optional(),
  steps: z.number().int().min(0).max(200000).nullable().optional(),
  intensity: intensitySchema.default('moderate'),
  avgHeartRate: z.number().int().min(30).max(250).nullable().optional(),
  manualKcal: z.number().min(0).max(10000).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
});

export const weightLogSchema = z.object({
  measuredAt: z.string().datetime().optional(),
  localDate: dateStringSchema.optional(),
  weightKg: z.number().min(25).max(350),
  note: z.string().max(500).nullable().optional(),
  source: z.enum(['manual', 'scale', 'import']).default('manual'),
});

export const waterLogSchema = z.object({
  localDate: dateStringSchema.optional(),
  loggedAt: z.string().datetime().optional(),
  amountMl: z.number().int().min(25).max(5000),
});

export const aiTextAnalysisSchema = z.object({
  text: z.string().trim().min(2).max(2000),
  mealType: mealTypeSchema.optional(),
  localDate: dateStringSchema.optional(),
  languageHint: z.enum(['auto', 'en', 'hi', 'hinglish']).optional().default('auto'),
});

export const aiCandidateItemSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.string().min(1),
  preparationMethod: z.string().nullable().optional().default(null),
  kcal: z.number().min(0),
  proteinG: z.number().min(0),
  carbsG: z.number().min(0),
  fatG: z.number().min(0),
  fibreG: z.number().min(0).optional().default(0),
  confidence: z.enum(['high', 'medium', 'low']),
  assumptions: z.string().optional().default(''),
});

export const aiFoodAnalysisResultSchema = z.object({
  detectedMealType: mealTypeSchema.nullable().optional().default(null),
  transcription: z.string().nullable().optional().default(null),
  items: z.array(aiCandidateItemSchema),
  needsClarification: z.boolean().default(false),
  followUpQuestions: z.array(z.string()).default([]),
  overallConfidence: z.enum(['high', 'medium', 'low']).default('medium'),
  disclaimer: z
    .string()
    .default('AI estimates are suggestions based on typical portions, not laboratory measurements. Please review and adjust before saving.'),
});

export type AiFoodAnalysisResult = z.infer<typeof aiFoodAnalysisResultSchema>;

export const assistantChatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  localDate: dateStringSchema.optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2000),
      }),
    )
    .max(12)
    .optional()
    .default([]),
});
