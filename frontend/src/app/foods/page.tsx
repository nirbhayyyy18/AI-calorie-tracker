'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, ChefHat, Plus, Search, Star, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import type { FoodItemRecord } from '@/lib/types';

interface RecipeRecord {
  id: string;
  name: string;
  servings: string;
  instructions: string | null;
  kcalPerServing: string;
  proteinPerServing: string;
  carbsPerServing: string;
  fatPerServing: string;
  fibrePerServing: string;
  ingredients: Array<{ foodItemId: string; quantity: string; unit: string }>;
}

export default function FoodsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'foods' | 'recipes'>('foods');
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<FoodItemRecord[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);

  // Custom food form
  const [name, setName] = useState('');
  const [servingSize, setServingSize] = useState(1);
  const [servingUnit, setServingUnit] = useState('serving');
  const [kcal, setKcal] = useState(0);
  const [proteinG, setProteinG] = useState(0);
  const [carbsG, setCarbsG] = useState(0);
  const [fatG, setFatG] = useState(0);
  const [fibreG, setFibreG] = useState(0);

  // Recipe builder form
  const [recipeName, setRecipeName] = useState('');
  const [recipeServings, setRecipeServings] = useState(2);
  const [recipeNotes, setRecipeNotes] = useState('');
  const [selectedIngredients, setSelectedIngredients] = useState<
    Array<{ foodItemId: string; name: string; quantity: number; unit: string }>
  >([]);
  const [pickerId, setPickerId] = useState('');
  const [pickerQty, setPickerQty] = useState(1);

  const [error, setError] = useState<string | null>(null);

  const loadFoods = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ foods: FoodItemRecord[] }>(
        `/api/v1/foods?q=${encodeURIComponent(query)}`,
      );
      setFoods(res.foods);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load foods.');
    }
  }, [user, query]);

  const loadRecipes = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ recipes: RecipeRecord[] }>('/api/v1/recipes');
      setRecipes(res.recipes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipes.');
    }
  }, [user]);

  useEffect(() => {
    const t = setTimeout(() => void loadFoods(), 200);
    return () => clearTimeout(t);
  }, [loadFoods]);

  useEffect(() => {
    void loadRecipes();
  }, [loadRecipes]);

  const handleCreateFood = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/v1/foods', {
        method: 'POST',
        body: JSON.stringify({
          name,
          servingSize: Number(servingSize),
          servingUnit,
          kcal: Number(kcal),
          proteinG: Number(proteinG),
          carbsG: Number(carbsG),
          fatG: Number(fatG),
          fibreG: Number(fibreG),
          source: 'user_custom',
        }),
      });
      setName('');
      setKcal(0);
      setProteinG(0);
      setCarbsG(0);
      setFatG(0);
      setFibreG(0);
      void loadFoods();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save custom food.');
    }
  };

  const handleDeleteFood = async (id: string) => {
    await apiFetch(`/api/v1/foods/${id}`, { method: 'DELETE' });
    void loadFoods();
  };

  const addIngredient = () => {
    const food = foods.find((f) => f.id === pickerId);
    if (!food) return;
    setSelectedIngredients((prev) => [
      ...prev,
      {
        foodItemId: food.id,
        name: food.name,
        quantity: Number(pickerQty) || 1,
        unit: food.servingUnit,
      },
    ]);
    setPickerQty(1);
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeName.trim() || selectedIngredients.length === 0) {
      setError('Add a recipe name and at least one ingredient.');
      return;
    }
    setError(null);
    try {
      await apiFetch('/api/v1/recipes', {
        method: 'POST',
        body: JSON.stringify({
          name: recipeName.trim(),
          servings: Math.max(0.5, Number(recipeServings) || 1),
          instructions: recipeNotes.trim() || null,
          ingredients: selectedIngredients.map((i) => ({
            foodItemId: i.foodItemId,
            quantity: i.quantity,
            unit: i.unit,
          })),
        }),
      });
      setRecipeName('');
      setRecipeNotes('');
      setSelectedIngredients([]);
      void loadRecipes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create recipe.');
    }
  };

  const handleDeleteRecipe = async (id: string) => {
    await apiFetch(`/api/v1/recipes/${id}`, { method: 'DELETE' });
    void loadRecipes();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Foods &amp; Recipes Library</h1>
          <p className="text-sm text-slate-500">
            Curated Indian food catalogue, custom foods, and homemade recipes with per-serving math.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            onClick={() => setTab('foods')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === 'foods' ? 'bg-brand-700 text-white' : 'text-slate-600'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Foods
          </button>
          <button
            onClick={() => setTab('recipes')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === 'recipes' ? 'bg-brand-700 text-white' : 'text-slate-600'
            }`}
          >
            <ChefHat className="h-3.5 w-3.5" /> My Recipes ({recipes.length})
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
      ) : null}

      {tab === 'foods' ? (
        <>
          <form onSubmit={handleCreateFood} className="card space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Add Custom Food</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="label">Food Name</label>
                <input required className="input" placeholder="e.g. Homemade Protein Shake" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Size</label>
                  <input type="number" step="0.5" className="input" value={servingSize} onChange={(e) => setServingSize(Number(e.target.value))} />
                </div>
                <div>
                  <label className="label">Unit</label>
                  <select className="input" value={servingUnit} onChange={(e) => setServingUnit(e.target.value)}>
                    <option value="serving">serving</option>
                    <option value="g">g</option>
                    <option value="ml">ml</option>
                    <option value="piece">piece</option>
                    <option value="bowl">bowl</option>
                    <option value="cup">cup</option>
                    <option value="tbsp">tbsp</option>
                    <option value="tsp">tsp</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">kcal</label>
                <input type="number" className="input stat-num" value={kcal} onChange={(e) => setKcal(Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Protein (g)</label>
                <input type="number" step="0.1" className="input stat-num" value={proteinG} onChange={(e) => setProteinG(Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Carbs (g)</label>
                <input type="number" step="0.1" className="input stat-num" value={carbsG} onChange={(e) => setCarbsG(Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Fat (g)</label>
                <input type="number" step="0.1" className="input stat-num" value={fatG} onChange={(e) => setFatG(Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Fibre (g)</label>
                <input type="number" step="0.1" className="input stat-num" value={fibreG} onChange={(e) => setFibreG(Number(e.target.value))} />
              </div>
              <div className="flex items-end">
                <button type="submit" disabled={!user} className="btn-primary w-full">
                  <Plus className="h-4 w-4" /> Save Food
                </button>
              </div>
            </div>
          </form>

          <div className="card space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                className="input pl-10"
                placeholder="Search catalogue & custom foods…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="divide-y divide-slate-100">
              {foods.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">No matching foods found.</p>
              ) : (
                foods.map((f) => (
                  <div key={f.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                        {f.isFavourite ? <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> : null}
                        {f.name}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          {f.userId ? 'custom' : 'Indian catalogue'}
                        </span>
                      </p>
                      <p className="text-slate-500">
                        {f.servingSize} {f.servingUnit} · P {f.proteinG}g · C {f.carbsG}g · F {f.fatG}g · Fibre {f.fibreG}g
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="stat-num font-bold text-slate-800">{Math.round(Number(f.kcal))} kcal</span>
                      {f.userId ? (
                        <button
                          onClick={() => void handleDeleteFood(f.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <form onSubmit={handleCreateRecipe} className="card space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Build Homemade Recipe</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="label">Recipe Name</label>
                <input
                  required
                  className="input"
                  placeholder="e.g. Mom's Dal Khichdi"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Servings Yield</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  className="input stat-num"
                  value={recipeServings}
                  onChange={(e) => setRecipeServings(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                className="input flex-1"
                value={pickerId}
                onChange={(e) => setPickerId(e.target.value)}
              >
                <option value="">Choose ingredient from food list…</option>
                {foods.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({Math.round(Number(f.kcal))} kcal / {f.servingSize} {f.servingUnit})
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.5"
                min={0.1}
                className="input w-24 stat-num"
                value={pickerQty}
                onChange={(e) => setPickerQty(Number(e.target.value))}
              />
              <button type="button" onClick={addIngredient} disabled={!pickerId} className="btn-secondary shrink-0">
                <Plus className="h-4 w-4" /> Add
              </button>
            </div>

            {selectedIngredients.length > 0 ? (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50 px-3">
                {selectedIngredients.map((ing, i) => (
                  <div key={i} className="flex items-center justify-between py-2 text-xs">
                    <span className="font-medium text-slate-800">
                      {ing.name} × {ing.quantity} {ing.unit}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIngredients((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <textarea
              rows={2}
              className="input resize-none"
              placeholder="Optional preparation notes"
              value={recipeNotes}
              onChange={(e) => setRecipeNotes(e.target.value)}
            />

            <div className="flex justify-end">
              <button type="submit" disabled={!user} className="btn-primary">
                <ChefHat className="h-4 w-4" /> Save Recipe
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {recipes.length === 0 ? (
              <div className="card py-10 text-center text-xs text-slate-500">
                No recipes saved yet. Build one above to calculate nutrition per serving automatically!
              </div>
            ) : (
              recipes.map((r) => (
                <div key={r.id} className="card flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{r.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Yield: {r.servings} servings · {r.ingredients.length} ingredients
                    </p>
                    <p className="mt-2 stat-num text-xs font-semibold text-brand-800">
                      Per serving: {Math.round(Number(r.kcalPerServing))} kcal · P {r.proteinPerServing}g · C {r.carbsPerServing}g · F {r.fatPerServing}g
                    </p>
                  </div>
                  <button
                    onClick={() => void handleDeleteRecipe(r.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
