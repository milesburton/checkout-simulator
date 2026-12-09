import { Category } from '../../sim/types';

/** Colours of the packs on the shelves, by department. */

export const PACKS: Readonly<Record<Category, readonly string[]>> = {
  [Category.FoodToGo]: [
    '#e9d9ae',
    '#d8632c',
    '#5a9a45',
    '#c8352d',
    '#f3efe2',
    '#3b86c4',
    '#2d2522',
  ],
  [Category.Produce]: ['#6f9f3c', '#d6402e', '#ee8a1d', '#d9c83a'],
  [Category.Bakery]: ['#c98a3f', '#b87333', '#8f5526', '#e0b878'],
  [Category.Grocery]: ['#b8322a', '#d98b2b', '#e6dcc3', '#3f6f45', '#274f86', '#d5b33c', '#7a3b22'],
  [Category.Snacks]: ['#e2b722', '#c8352d', '#7b3f96', '#2f7fb8', '#e77a2b', '#4f9a45', '#54301c'],
  [Category.Household]: [
    '#3c8fc4',
    '#e9eef0',
    '#8c6bbd',
    '#4fb0a0',
    '#e88aa8',
    '#f2d04a',
    '#2e5f9e',
  ],
  [Category.ToiletRoll]: ['#ffffff', '#f1f4f8', '#dfe9f4', '#f7e9ef', '#8fb8dc'],
  [Category.Dairy]: ['#f7f7f2', '#e8eef5', '#3f78b5', '#4a9a5a', '#f1dc8c', '#f5f1e2', '#c9423c'],
  [Category.Chilled]: ['#c96a5a', '#e8b9a4', '#5c8a4a', '#f0e6d0', '#a8372f', '#d99a4a', '#3d4f5a'],
  [Category.Frozen]: ['#2f6fae', '#e8f1f6', '#3f9a5a', '#c43f3a', '#f0b63c', '#6fb7d8'],
  [Category.Alcohol]: ['#1f3d2a', '#5a1226', '#a8651c', '#cfdcdc', '#2a2420'],
};

/** Whether a given item is still on the shelf. Each one always sells at the same point. */
export type InStock = (item: number) => boolean;
