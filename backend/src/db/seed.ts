import 'dotenv/config';
import { getSql, closeDb } from './index.js';

/**
 * Curated common Indian foods catalogue (approximate household serving estimates).
 * Source is explicitly labeled 'curated_indian_catalogue' so the UI can distinguish
 * catalogue estimates from verified nutrition labels or AI suggestions.
 */
export const INDIAN_FOOD_SEED = [
  { name: 'Whole Wheat Roti (Chapati)', servingSize: 1, servingUnit: 'piece', kcal: 104, proteinG: 3.1, carbsG: 18.2, fatG: 2.1, fibreG: 2.7 },
  { name: 'Aloo Paratha (Medium, light ghee)', servingSize: 1, servingUnit: 'piece', kcal: 260, proteinG: 5.5, carbsG: 36.0, fatG: 10.2, fibreG: 3.5 },
  { name: 'Plain Paratha', servingSize: 1, servingUnit: 'piece', kcal: 210, proteinG: 4.5, carbsG: 28.0, fatG: 8.5, fibreG: 2.8 },
  { name: 'Paneer Paratha', servingSize: 1, servingUnit: 'piece', kcal: 310, proteinG: 12.0, carbsG: 32.0, fatG: 14.5, fibreG: 3.0 },
  { name: 'Steamed White Rice (Cooked)', servingSize: 1, servingUnit: 'bowl', kcal: 205, proteinG: 4.2, carbsG: 45.0, fatG: 0.4, fibreG: 0.6 },
  { name: 'Jeera Rice', servingSize: 1, servingUnit: 'bowl', kcal: 245, proteinG: 4.5, carbsG: 44.0, fatG: 5.5, fibreG: 1.0 },
  { name: 'Dal Tadka (Toor/Arhar)', servingSize: 1, servingUnit: 'bowl', kcal: 180, proteinG: 9.0, carbsG: 24.0, fatG: 5.5, fibreG: 5.5 },
  { name: 'Moong Dal (Plain cooked)', servingSize: 1, servingUnit: 'bowl', kcal: 150, proteinG: 9.5, carbsG: 22.0, fatG: 2.5, fibreG: 5.0 },
  { name: 'Rajma Curry', servingSize: 1, servingUnit: 'bowl', kcal: 220, proteinG: 10.5, carbsG: 32.0, fatG: 5.8, fibreG: 8.0 },
  { name: 'Chole (Chickpea Curry)', servingSize: 1, servingUnit: 'bowl', kcal: 245, proteinG: 10.0, carbsG: 34.0, fatG: 7.5, fibreG: 8.5 },
  { name: 'Plain Curd / Dahi (Toned)', servingSize: 1, servingUnit: 'bowl', kcal: 98, proteinG: 5.2, carbsG: 7.5, fatG: 4.8, fibreG: 0 },
  { name: 'Greek Yogurt / Hung Curd', servingSize: 100, servingUnit: 'g', kcal: 97, proteinG: 9.0, carbsG: 4.0, fatG: 5.0, fibreG: 0 },
  { name: 'Paneer (Raw, fresh)', servingSize: 100, servingUnit: 'g', kcal: 265, proteinG: 18.3, carbsG: 3.4, fatG: 20.8, fibreG: 0 },
  { name: 'Low-Fat Paneer', servingSize: 100, servingUnit: 'g', kcal: 175, proteinG: 22.0, carbsG: 4.0, fatG: 8.0, fibreG: 0 },
  { name: 'Paneer Bhurji', servingSize: 1, servingUnit: 'bowl', kcal: 295, proteinG: 16.5, carbsG: 8.0, fatG: 22.0, fibreG: 1.8 },
  { name: 'Palak Paneer', servingSize: 1, servingUnit: 'bowl', kcal: 270, proteinG: 13.5, carbsG: 11.0, fatG: 19.0, fibreG: 3.5 },
  { name: 'Poha (with peanuts & veggies)', servingSize: 1, servingUnit: 'bowl', kcal: 250, proteinG: 5.5, carbsG: 40.0, fatG: 7.5, fibreG: 3.2 },
  { name: 'Upma (Rava)', servingSize: 1, servingUnit: 'bowl', kcal: 230, proteinG: 6.0, carbsG: 36.0, fatG: 7.0, fibreG: 2.8 },
  { name: 'Idli (Steamed)', servingSize: 2, servingUnit: 'piece', kcal: 116, proteinG: 4.0, carbsG: 24.0, fatG: 0.4, fibreG: 1.6 },
  { name: 'Plain Dosa', servingSize: 1, servingUnit: 'piece', kcal: 168, proteinG: 3.9, carbsG: 29.0, fatG: 3.7, fibreG: 1.4 },
  { name: 'Masala Dosa', servingSize: 1, servingUnit: 'piece', kcal: 320, proteinG: 6.5, carbsG: 48.0, fatG: 11.0, fibreG: 3.5 },
  { name: 'Sambar', servingSize: 1, servingUnit: 'bowl', kcal: 115, proteinG: 5.2, carbsG: 16.0, fatG: 3.0, fibreG: 4.0 },
  { name: 'Besan Chilla (Plain)', servingSize: 1, servingUnit: 'piece', kcal: 140, proteinG: 7.2, carbsG: 17.0, fatG: 4.5, fibreG: 3.5 },
  { name: 'Moong Dal Chilla', servingSize: 1, servingUnit: 'piece', kcal: 130, proteinG: 8.0, carbsG: 16.0, fatG: 3.8, fibreG: 3.0 },
  { name: 'Oats (Rolled, dry)', servingSize: 50, servingUnit: 'g', kcal: 190, proteinG: 6.5, carbsG: 34.0, fatG: 3.5, fibreG: 5.0 },
  { name: 'Boiled Egg (Whole)', servingSize: 1, servingUnit: 'piece', kcal: 78, proteinG: 6.3, carbsG: 0.6, fatG: 5.3, fibreG: 0 },
  { name: 'Egg White (Boiled)', servingSize: 1, servingUnit: 'piece', kcal: 17, proteinG: 3.6, carbsG: 0.2, fatG: 0.1, fibreG: 0 },
  { name: 'Chicken Breast (Cooked, grilled)', servingSize: 100, servingUnit: 'g', kcal: 165, proteinG: 31.0, carbsG: 0, fatG: 3.6, fibreG: 0 },
  { name: 'Chicken Curry (Homestyle)', servingSize: 1, servingUnit: 'bowl', kcal: 260, proteinG: 24.0, carbsG: 8.0, fatG: 14.5, fibreG: 1.5 },
  { name: 'Soya Chunks (Dry)', servingSize: 50, servingUnit: 'g', kcal: 172, proteinG: 26.0, carbsG: 16.5, fatG: 0.3, fibreG: 6.5 },
  { name: 'Sprouted Moong Salad', servingSize: 1, servingUnit: 'bowl', kcal: 120, proteinG: 8.5, carbsG: 19.0, fatG: 0.8, fibreG: 5.5 },
  { name: 'Mixed Veg Sabzi', servingSize: 1, servingUnit: 'bowl', kcal: 135, proteinG: 3.5, carbsG: 14.0, fatG: 7.0, fibreG: 4.5 },
  { name: 'Bhindi Masala', servingSize: 1, servingUnit: 'bowl', kcal: 125, proteinG: 2.8, carbsG: 11.0, fatG: 7.5, fibreG: 4.2 },
  { name: 'Khichdi (Moong dal & rice)', servingSize: 1, servingUnit: 'bowl', kcal: 215, proteinG: 7.8, carbsG: 34.0, fatG: 5.0, fibreG: 3.5 },
  { name: 'Whey Protein (1 scoop)', servingSize: 1, servingUnit: 'serving', kcal: 120, proteinG: 24.0, carbsG: 3.0, fatG: 1.5, fibreG: 0 },
  { name: 'Toned Milk', servingSize: 250, servingUnit: 'ml', kcal: 150, proteinG: 7.8, carbsG: 12.0, fatG: 7.5, fibreG: 0 },
  { name: 'Masala Chai (with milk & 1 tsp sugar)', servingSize: 1, servingUnit: 'cup', kcal: 85, proteinG: 2.5, carbsG: 11.0, fatG: 3.2, fibreG: 0 },
  { name: 'Banana (Medium)', servingSize: 1, servingUnit: 'piece', kcal: 105, proteinG: 1.3, carbsG: 27.0, fatG: 0.4, fibreG: 3.1 },
  { name: 'Apple (Medium)', servingSize: 1, servingUnit: 'piece', kcal: 95, proteinG: 0.5, carbsG: 25.0, fatG: 0.3, fibreG: 4.4 },
  { name: 'Roasted Chana', servingSize: 30, servingUnit: 'g', kcal: 110, proteinG: 6.0, carbsG: 18.0, fatG: 1.8, fibreG: 4.0 },
  { name: 'Almonds (Badam)', servingSize: 10, servingUnit: 'piece', kcal: 70, proteinG: 2.5, carbsG: 2.6, fatG: 6.0, fibreG: 1.5 },
  { name: 'Peanut Butter', servingSize: 1, servingUnit: 'tbsp', kcal: 95, proteinG: 4.0, carbsG: 3.2, fatG: 8.0, fibreG: 1.0 },
  { name: 'Desi Ghee', servingSize: 1, servingUnit: 'tsp', kcal: 45, proteinG: 0, carbsG: 0, fatG: 5.0, fibreG: 0 },
];

async function seed() {
  const sql = getSql();
  let inserted = 0;

  for (const item of INDIAN_FOOD_SEED) {
    const existing = await sql<{ id: string }[]>`
      SELECT id FROM food_items WHERE user_id IS NULL AND name = ${item.name} LIMIT 1
    `;

    if (existing.length === 0) {
      await sql`
        INSERT INTO food_items (
          user_id, name, serving_size, serving_unit, kcal, protein_g, carbs_g, fat_g, fibre_g, source
        ) VALUES (
          NULL, ${item.name}, ${item.servingSize}, ${item.servingUnit},
          ${item.kcal}, ${item.proteinG}, ${item.carbsG}, ${item.fatG}, ${item.fibreG},
          'curated_indian_catalogue'
        )
      `;
      inserted += 1;
    }
  }

  console.log(
    `Seed complete: inserted ${inserted} new curated Indian food items (${INDIAN_FOOD_SEED.length} total checked).`,
  );
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await closeDb();
  });
