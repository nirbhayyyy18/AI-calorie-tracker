-- AI Calorie Tracker — Plain PostgreSQL Schema (no Drizzle ORM, no RLS)
-- Run via `npm run db:init` inside backend/ or paste into Supabase SQL Editor.
-- Access control & per-user isolation are enforced in the Express backend API (WHERE user_id = $1).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. profiles (1:1 with Supabase auth.users.id)
CREATE TABLE IF NOT EXISTS profiles (
  user_id uuid PRIMARY KEY,
  display_name text NOT NULL DEFAULT 'User',
  date_of_birth date,
  height_cm numeric(5, 1),
  sex_for_bmr text NOT NULL DEFAULT 'unspecified' CHECK (sex_for_bmr IN ('male', 'female', 'unspecified')),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_units text NOT NULL DEFAULT 'metric' CHECK (preferred_units IN ('metric', 'imperial')),
  dietary_preference text NOT NULL DEFAULT 'veg',
  step_target integer DEFAULT 8000,
  water_goal_ml integer NOT NULL DEFAULT 2500,
  language text NOT NULL DEFAULT 'hinglish',
  separate_exercise_mode boolean NOT NULL DEFAULT true,
  retain_meal_photos boolean NOT NULL DEFAULT true,
  quiet_hours_start text,
  quiet_hours_end text,
  notifications_enabled boolean NOT NULL DEFAULT true,
  theme text NOT NULL DEFAULT 'system',
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. goals
CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  start_weight_kg numeric(5, 2) NOT NULL,
  target_weight_kg numeric(5, 2) NOT NULL,
  pace text NOT NULL DEFAULT 'maintain',
  activity_level text NOT NULL DEFAULT 'sedentary',
  calorie_target integer NOT NULL,
  protein_target_g integer NOT NULL,
  carbs_target_g integer NOT NULL,
  fat_target_g integer NOT NULL,
  fibre_target_g integer NOT NULL DEFAULT 30,
  is_active boolean NOT NULL DEFAULT true,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS goals_user_active_idx ON goals (user_id, is_active);

-- 3. weight_logs
CREATE TABLE IF NOT EXISTS weight_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  local_date date NOT NULL,
  measured_at timestamptz NOT NULL DEFAULT now(),
  weight_kg numeric(5, 2) NOT NULL,
  note text,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS weight_logs_user_date_idx ON weight_logs (user_id, measured_at DESC);

-- 4. food_items (user_id NULL = shared curated Indian food catalogue)
CREATE TABLE IF NOT EXISTS food_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES profiles(user_id) ON DELETE CASCADE,
  name text NOT NULL,
  brand text,
  serving_size numeric(8, 2) NOT NULL DEFAULT 1,
  serving_unit text NOT NULL DEFAULT 'serving',
  kcal numeric(8, 2) NOT NULL,
  protein_g numeric(8, 2) NOT NULL DEFAULT 0,
  carbs_g numeric(8, 2) NOT NULL DEFAULT 0,
  fat_g numeric(8, 2) NOT NULL DEFAULT 0,
  fibre_g numeric(8, 2) NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'user_custom',
  is_favourite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_items_user_idx ON food_items (user_id);
CREATE INDEX IF NOT EXISTS food_items_name_idx ON food_items (name);

-- 5. recipes
CREATE TABLE IF NOT EXISTS recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  name text NOT NULL,
  servings numeric(6, 2) NOT NULL DEFAULT 1,
  instructions text,
  kcal_per_serving numeric(8, 2) NOT NULL DEFAULT 0,
  protein_per_serving numeric(8, 2) NOT NULL DEFAULT 0,
  carbs_per_serving numeric(8, 2) NOT NULL DEFAULT 0,
  fat_per_serving numeric(8, 2) NOT NULL DEFAULT 0,
  fibre_per_serving numeric(8, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recipes_user_idx ON recipes (user_id);

-- 6. recipe_ingredients
CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id uuid NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  food_item_id uuid NOT NULL REFERENCES food_items(id) ON DELETE RESTRICT,
  quantity numeric(8, 2) NOT NULL,
  unit text NOT NULL DEFAULT 'serving'
);
CREATE INDEX IF NOT EXISTS recipe_ingredients_recipe_idx ON recipe_ingredients (recipe_id);

-- 7. meals
CREATE TABLE IF NOT EXISTS meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  local_date date NOT NULL,
  logged_at timestamptz NOT NULL DEFAULT now(),
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'snacks', 'dinner', 'custom')),
  input_method text NOT NULL DEFAULT 'manual',
  note text,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('draft', 'confirmed')),
  idempotency_key text,
  photo_path text,
  total_kcal numeric(8, 2) NOT NULL DEFAULT 0,
  total_protein_g numeric(8, 2) NOT NULL DEFAULT 0,
  total_carbs_g numeric(8, 2) NOT NULL DEFAULT 0,
  total_fat_g numeric(8, 2) NOT NULL DEFAULT 0,
  total_fibre_g numeric(8, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meals_user_date_idx ON meals (user_id, local_date);
CREATE UNIQUE INDEX IF NOT EXISTS meals_user_idempotency_uidx
  ON meals (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 8. meal_items
CREATE TABLE IF NOT EXISTS meal_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  food_item_id uuid REFERENCES food_items(id) ON DELETE SET NULL,
  food_name_snapshot text NOT NULL,
  quantity numeric(8, 2) NOT NULL DEFAULT 1,
  unit text NOT NULL DEFAULT 'serving',
  preparation_method text,
  kcal numeric(8, 2) NOT NULL,
  protein_g numeric(8, 2) NOT NULL DEFAULT 0,
  carbs_g numeric(8, 2) NOT NULL DEFAULT 0,
  fat_g numeric(8, 2) NOT NULL DEFAULT 0,
  fibre_g numeric(8, 2) NOT NULL DEFAULT 0,
  estimate_metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meal_items_meal_idx ON meal_items (meal_id);

-- 9. activities
CREATE TABLE IF NOT EXISTS activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  local_date date NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  activity_type text NOT NULL,
  custom_label text,
  duration_minutes numeric(7, 1) NOT NULL,
  distance_km numeric(7, 2),
  steps integer,
  intensity text NOT NULL DEFAULT 'moderate',
  avg_heart_rate integer,
  estimated_kcal integer NOT NULL,
  method text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activities_user_date_idx ON activities (user_id, local_date);

-- 10. water_logs
CREATE TABLE IF NOT EXISTS water_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  local_date date NOT NULL,
  logged_at timestamptz NOT NULL DEFAULT now(),
  amount_ml integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS water_logs_user_date_idx ON water_logs (user_id, local_date);

-- 11. daily_summaries
CREATE TABLE IF NOT EXISTS daily_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  local_date date NOT NULL,
  consumed_kcal integer NOT NULL DEFAULT 0,
  protein_g numeric(8, 2) NOT NULL DEFAULT 0,
  carbs_g numeric(8, 2) NOT NULL DEFAULT 0,
  fat_g numeric(8, 2) NOT NULL DEFAULT 0,
  fibre_g numeric(8, 2) NOT NULL DEFAULT 0,
  activity_kcal integer NOT NULL DEFAULT 0,
  water_ml integer NOT NULL DEFAULT 0,
  meals_count integer NOT NULL DEFAULT 0,
  calculation_version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS daily_summaries_user_date_uidx
  ON daily_summaries (user_id, local_date);

-- 12. milestone_events
CREATE TABLE IF NOT EXISTS milestone_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  milestone_weight_kg numeric(5, 2) NOT NULL,
  direction text NOT NULL CHECK (direction IN ('loss', 'gain')),
  kg_from_start numeric(5, 2) NOT NULL,
  achieved_at timestamptz NOT NULL DEFAULT now(),
  source_weight_log_id uuid NOT NULL REFERENCES weight_logs(id) ON DELETE CASCADE,
  message text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS milestone_events_unique_uidx
  ON milestone_events (user_id, goal_id, milestone_weight_kg);
CREATE INDEX IF NOT EXISTS milestone_events_user_idx ON milestone_events (user_id);

-- 13. ai_interactions
CREATE TABLE IF NOT EXISTS ai_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  input_type text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  request_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  structured_result jsonb,
  status text NOT NULL DEFAULT 'success',
  latency_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_interactions_user_created_idx ON ai_interactions (user_id, created_at DESC);

-- 14. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_read_idx ON notifications (user_id, read_at);

-- Private storage bucket for meal photos (optional — skip if not using Supabase Storage)
-- You can also create a private bucket named "meal-photos" directly in the Supabase Storage dashboard.
