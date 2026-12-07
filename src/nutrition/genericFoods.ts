/**
 * Common foods (Mexican diet first), per 100 g edible portion, with a typical serving.
 * Approximate values from USDA FoodData Central (public domain) for the equivalent food; cooked where noted.
 * Search is accent-insensitive and also matches `aka` synonyms.
 */
import type { Food } from './types';

// [id, name, kcal, protein, carbs, fat, servingGrams, servingLabel, aka?]
type Row = [string, string, number, number, number, number, number, string, string?];

const ROWS: Row[] = [
  // Tortillas, pan y cereales
  ['tortilla-maiz', 'Tortilla de maíz', 218, 5.7, 44.6, 2.9, 30, '1 pieza'],
  ['tortilla-harina', 'Tortilla de harina', 304, 8.1, 50, 7.7, 45, '1 pieza'],
  ['tostada', 'Tostada de maíz horneada', 470, 7.5, 65, 20, 12, '1 pieza'],
  ['totopos', 'Totopos', 497, 7, 63, 24, 28, '1 puñado'],
  ['bolillo', 'Bolillo', 280, 9, 55, 2.5, 70, '1 pieza', 'telera pan blanco'],
  ['pan-caja', 'Pan de caja blanco', 266, 9, 49, 3.3, 27, '1 rebanada', 'pan bimbo'],
  ['pan-integral', 'Pan integral', 247, 13, 41, 3.4, 30, '1 rebanada'],
  ['concha', 'Concha (pan dulce)', 390, 7, 58, 14, 70, '1 pieza', 'pan dulce'],
  ['arroz-blanco', 'Arroz blanco cocido', 130, 2.7, 28, 0.3, 150, '1 taza'],
  ['arroz-rojo', 'Arroz rojo (a la mexicana)', 160, 3, 28, 4, 150, '1 taza'],
  ['arroz-integral', 'Arroz integral cocido', 123, 2.7, 25.6, 1, 150, '1 taza'],
  ['pasta', 'Pasta cocida', 158, 5.8, 31, 0.9, 140, '1 taza', 'espagueti sopa'],
  ['sopa-fideo', 'Sopa de fideo', 60, 2, 9, 1.8, 250, '1 plato'],
  ['avena', 'Avena en hojuelas (cruda)', 379, 13, 68, 6.5, 40, '1/2 taza'],
  ['avena-cocida', 'Avena cocida con agua', 71, 2.5, 12, 1.5, 234, '1 taza'],
  ['granola', 'Granola', 471, 10, 64, 20, 50, '1/2 taza'],
  ['cereal-maiz', 'Cereal de hojuelas de maíz', 357, 7.5, 84, 0.4, 30, '1 taza', 'corn flakes'],
  ['papa', 'Papa cocida', 87, 1.9, 20, 0.1, 150, '1 pieza mediana'],
  ['papas-fritas', 'Papas a la francesa', 312, 3.4, 41, 15, 117, '1 orden mediana'],
  ['camote', 'Camote cocido', 90, 2, 21, 0.2, 130, '1 pieza'],
  ['elote', 'Elote cocido', 96, 3.4, 21, 1.5, 100, '1 pieza', 'esquite maiz'],
  // Leguminosas
  ['frijoles-cocidos', 'Frijoles negros cocidos', 132, 8.9, 23.7, 0.5, 170, '1 taza', 'frijol'],
  ['frijoles-refritos', 'Frijoles refritos', 155, 6, 19, 6, 120, '1/2 taza'],
  ['lentejas', 'Lentejas cocidas', 116, 9, 20, 0.4, 200, '1 taza'],
  ['garbanzos', 'Garbanzos cocidos', 164, 8.9, 27, 2.6, 160, '1 taza'],
  ['habas', 'Habas cocidas', 110, 7.6, 19.6, 0.4, 170, '1 taza'],
  // Huevo, carnes y pescados
  ['huevo', 'Huevo entero', 143, 12.6, 0.7, 9.5, 50, '1 pieza'],
  ['huevo-revuelto', 'Huevo revuelto con aceite', 170, 11, 1.6, 13, 100, '2 huevos'],
  ['clara-huevo', 'Clara de huevo', 52, 10.9, 0.7, 0.2, 33, '1 clara'],
  ['pechuga-pollo', 'Pechuga de pollo a la plancha', 165, 31, 0, 3.6, 120, '1 filete'],
  ['muslo-pollo', 'Muslo de pollo con piel, cocido', 229, 24, 0, 15, 100, '1 pieza'],
  ['pollo-deshebrado', 'Pollo deshebrado', 175, 28, 0, 6.5, 80, '1/2 taza'],
  ['res-bistec', 'Bistec de res asado', 217, 30, 0, 10, 120, '1 bistec', 'carne asada'],
  ['res-molida', 'Carne molida de res (80/20) cocida', 254, 26, 0, 17, 100, '100 g', 'picadillo'],
  ['cerdo-lomo', 'Lomo de cerdo asado', 196, 29, 0, 8, 120, '1 porción'],
  ['chuleta-cerdo', 'Chuleta de cerdo', 231, 26, 0, 14, 120, '1 pieza'],
  ['pastor', 'Carne al pastor', 250, 20, 4, 17, 30, '1 taco (carne)'],
  ['chorizo', 'Chorizo', 455, 24, 2, 38, 30, '2 cucharadas'],
  ['jamon', 'Jamón de pavo', 110, 16, 3, 3.5, 20, '1 rebanada'],
  ['salchicha', 'Salchicha de pavo', 180, 12, 4, 13, 40, '1 pieza'],
  ['tocino', 'Tocino frito', 541, 37, 1.4, 42, 8, '1 rebanada'],
  ['atun-agua', 'Atún en agua (escurrido)', 116, 25.5, 0, 0.8, 100, '1 lata'],
  ['salmon', 'Salmón cocido', 206, 22, 0, 12, 120, '1 filete'],
  ['tilapia', 'Tilapia a la plancha', 128, 26, 0, 2.7, 120, '1 filete', 'pescado'],
  ['camaron', 'Camarón cocido', 99, 24, 0.2, 0.3, 100, '100 g'],
  // Lácteos
  ['leche-entera', 'Leche entera', 61, 3.2, 4.8, 3.3, 240, '1 vaso'],
  ['leche-light', 'Leche semidescremada', 46, 3.4, 4.9, 1.5, 240, '1 vaso', 'deslactosada light'],
  ['leche-almendra', 'Bebida de almendra sin azúcar', 15, 0.6, 0.3, 1.2, 240, '1 vaso'],
  ['yogur-natural', 'Yogur natural', 61, 3.5, 4.7, 3.3, 150, '1 vaso'],
  ['yogur-griego', 'Yogur griego natural', 97, 9, 3.9, 5, 150, '1 vaso'],
  ['queso-panela', 'Queso panela', 250, 18, 3, 18, 40, '1 rebanada'],
  ['queso-oaxaca', 'Queso Oaxaca', 300, 22, 2, 23, 30, '1 porción', 'quesillo'],
  ['queso-fresco', 'Queso fresco', 299, 18, 3, 24, 30, '1 porción'],
  ['queso-amarillo', 'Queso amarillo', 371, 18, 7, 30, 21, '1 rebanada', 'americano'],
  ['queso-cottage', 'Queso cottage', 98, 11, 3.4, 4.3, 110, '1/2 taza'],
  ['crema', 'Crema ácida', 198, 2.4, 4.6, 19, 15, '1 cucharada'],
  ['mantequilla', 'Mantequilla', 717, 0.9, 0.1, 81, 5, '1 cucharadita'],
  // Grasas, semillas
  ['aceite', 'Aceite vegetal', 884, 0, 0, 100, 5, '1 cucharadita', 'oliva canola'],
  ['aguacate', 'Aguacate', 160, 2, 8.5, 14.7, 70, '1/2 pieza'],
  ['guacamole', 'Guacamole', 155, 2, 8.6, 13.5, 60, '1/4 taza'],
  ['mayonesa', 'Mayonesa', 680, 1, 0.6, 75, 15, '1 cucharada'],
  ['cacahuates', 'Cacahuates tostados', 585, 24, 21, 50, 30, '1 puñado', 'mani'],
  ['almendras', 'Almendras', 579, 21, 22, 50, 28, '1 puñado'],
  ['nueces', 'Nueces', 654, 15, 14, 65, 28, '1 puñado'],
  ['crema-cacahuate', 'Crema de cacahuate', 588, 25, 20, 50, 16, '1 cucharada'],
  ['chia', 'Semillas de chía', 486, 17, 42, 31, 12, '1 cucharada'],
  // Verduras
  ['jitomate', 'Jitomate', 18, 0.9, 3.9, 0.2, 120, '1 pieza', 'tomate'],
  ['cebolla', 'Cebolla', 40, 1.1, 9.3, 0.1, 40, '1/4 pieza'],
  ['lechuga', 'Lechuga', 15, 1.4, 2.9, 0.2, 50, '1 taza'],
  ['espinaca', 'Espinaca cruda', 23, 2.9, 3.6, 0.4, 30, '1 taza'],
  ['brocoli', 'Brócoli cocido', 35, 2.4, 7.2, 0.4, 90, '1 taza'],
  ['zanahoria', 'Zanahoria', 41, 0.9, 9.6, 0.2, 60, '1 pieza'],
  ['calabacita', 'Calabacita cocida', 15, 1.1, 2.7, 0.4, 120, '1 taza'],
  ['chayote', 'Chayote cocido', 22, 0.6, 4.5, 0.5, 120, '1 taza'],
  ['nopales', 'Nopales cocidos', 15, 1.3, 3.3, 0.1, 150, '1 taza', 'nopal'],
  ['pepino', 'Pepino', 15, 0.7, 3.6, 0.1, 100, '1/2 pieza'],
  ['chile', 'Chile jalapeño', 29, 0.9, 6.5, 0.4, 14, '1 pieza'],
  ['champinones', 'Champiñones', 22, 3.1, 3.3, 0.3, 70, '1 taza'],
  ['ensalada-verde', 'Ensalada verde (sin aderezo)', 17, 1.2, 3.3, 0.2, 100, '1 plato'],
  ['salsa-roja', 'Salsa roja/verde casera', 30, 1.3, 6.5, 0.2, 30, '2 cucharadas'],
  // Frutas
  ['platano', 'Plátano', 89, 1.1, 23, 0.3, 120, '1 pieza', 'banana'],
  ['manzana', 'Manzana', 52, 0.3, 14, 0.2, 180, '1 pieza'],
  ['naranja', 'Naranja', 47, 0.9, 12, 0.1, 130, '1 pieza'],
  ['jugo-naranja', 'Jugo de naranja natural', 45, 0.7, 10.4, 0.2, 240, '1 vaso'],
  ['mango', 'Mango', 60, 0.8, 15, 0.4, 200, '1 pieza'],
  ['papaya', 'Papaya', 43, 0.5, 11, 0.3, 140, '1 taza'],
  ['pina', 'Piña', 50, 0.5, 13, 0.1, 165, '1 taza'],
  ['sandia', 'Sandía', 30, 0.6, 7.6, 0.2, 150, '1 taza'],
  ['melon', 'Melón', 34, 0.8, 8.2, 0.2, 160, '1 taza'],
  ['fresas', 'Fresas', 32, 0.7, 7.7, 0.3, 150, '1 taza'],
  ['uvas', 'Uvas', 69, 0.7, 18, 0.2, 90, '1 taza'],
  ['guayaba', 'Guayaba', 68, 2.6, 14, 1, 55, '1 pieza'],
  ['pera', 'Pera', 57, 0.4, 15, 0.1, 180, '1 pieza'],
  ['limon', 'Limón', 29, 1.1, 9.3, 0.3, 20, '1 pieza'],
  // Platillos
  ['taco-pastor', 'Taco al pastor', 210, 10, 20, 10, 80, '1 taco'],
  ['taco-bistec', 'Taco de bistec', 190, 12, 19, 7, 80, '1 taco', 'asada'],
  ['quesadilla', 'Quesadilla de queso (maíz)', 280, 12, 26, 14, 90, '1 pieza'],
  ['enchiladas', 'Enchiladas de pollo con salsa', 170, 10, 16, 7, 300, '3 piezas'],
  ['chilaquiles', 'Chilaquiles con salsa', 190, 5, 22, 9, 250, '1 plato'],
  ['tamal', 'Tamal de pollo/rojo', 220, 7, 24, 11, 130, '1 pieza'],
  ['torta', 'Torta de jamón', 245, 11, 30, 9, 250, '1 pieza'],
  ['pozole', 'Pozole rojo', 70, 5, 7, 2.5, 400, '1 plato'],
  ['tinga', 'Tinga de pollo', 140, 15, 5, 7, 100, '1/2 taza'],
  ['mole', 'Pollo con mole', 210, 16, 9, 12, 250, '1 porción'],
  ['sopa-verduras', 'Sopa de verduras', 35, 1.5, 6, 0.8, 250, '1 plato'],
  ['pizza', 'Pizza de pepperoni', 290, 12, 33, 12, 110, '1 rebanada'],
  ['hamburguesa', 'Hamburguesa sencilla', 250, 13, 26, 11, 200, '1 pieza'],
  ['hot-dog', 'Hot dog', 260, 10, 23, 15, 100, '1 pieza'],
  ['sushi', 'Sushi (rollo)', 150, 5, 28, 2, 200, '1 rollo (8 pzas)'],
  // Botanas y dulces
  ['papitas', 'Papas fritas de bolsa', 536, 7, 53, 34, 45, '1 bolsa chica', 'sabritas'],
  ['galletas-maria', 'Galletas María', 440, 7, 74, 13, 6, '1 galleta'],
  ['chocolate', 'Chocolate con leche', 535, 7.7, 59, 30, 40, '1 barra'],
  ['helado', 'Helado de vainilla', 207, 3.5, 24, 11, 70, '1 bola'],
  ['palomitas', 'Palomitas naturales', 387, 13, 78, 4.5, 25, '3 tazas'],
  ['azucar', 'Azúcar', 387, 0, 100, 0, 4, '1 cucharadita'],
  ['miel', 'Miel', 304, 0.3, 82, 0, 21, '1 cucharada'],
  ['proteina-polvo', 'Proteína en polvo (whey)', 400, 78, 10, 6, 30, '1 scoop'],
  // Bebidas
  ['refresco', 'Refresco de cola', 42, 0, 10.6, 0, 600, '1 botella 600 ml', 'coca soda'],
  ['refresco-light', 'Refresco sin azúcar', 0, 0, 0, 0, 355, '1 lata'],
  ['agua-fresca', 'Agua fresca con azúcar', 40, 0, 10, 0, 500, '1 vaso grande', 'horchata jamaica'],
  ['cafe-negro', 'Café negro', 1, 0.1, 0, 0, 240, '1 taza'],
  ['cafe-leche', 'Café con leche', 35, 1.9, 2.9, 1.8, 240, '1 taza', 'latte'],
  ['cerveza', 'Cerveza', 43, 0.5, 3.6, 0, 355, '1 lata'],
  ['vino', 'Vino tinto', 85, 0.1, 2.6, 0, 150, '1 copa'],
  ['tequila', 'Tequila / destilado', 231, 0, 0, 0, 45, '1 caballito', 'mezcal vodka whisky ron'],
];

export const GENERIC_FOODS: Food[] = ROWS.map(([id, name, kcal, protein, carbs, fat, g, label]) => ({
  id: `gen:${id}`,
  source: 'generic',
  barcode: null,
  name,
  brand: null,
  per100: { kcal, protein, carbs, fat, fiber: null },
  serving: { grams: g, label },
  updatedAt: 0,
}));

const AKA = new Map(ROWS.map((r) => [`gen:${r[0]}`, r[8] ?? '']));

/** Lowercase, accents removed. */
export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Generic foods whose name or synonyms contain every word of the query. */
export function searchGeneric(query: string, limit = 30): Food[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return GENERIC_FOODS.filter((f) => {
    const hay = fold(`${f.name} ${AKA.get(f.id) ?? ''}`);
    return words.every((w) => hay.includes(w));
  }).slice(0, limit);
}
