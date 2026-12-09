import { Category, TileType } from '../sim/types';

/** Flat colours for each kind of tile and each department, used by the mini-map. */

export const TILE_COLOURS: Readonly<Record<TileType, string>> = {
  [TileType.Floor]: '#e4e1d9',
  [TileType.Aisle]: '#d9d6cd',
  [TileType.Shelf]: '#9a6b3f',
  [TileType.SelfCheckout]: '#2f7fd6',
  [TileType.MannedCheckout]: '#2f9e55',
  [TileType.Entrance]: '#7fd0c0',
  [TileType.Exit]: '#f0a58c',
  [TileType.GuardianPost]: '#f5c93b',
  [TileType.Wall]: '#6b7075',
  [TileType.Barrier]: '#8f979d',
  [TileType.Kiosk]: '#b98a56',
  [TileType.ReceiptGate]: '#f5c93b',
  [TileType.StockRack]: '#c47a35',
  [TileType.Table]: '#b98a56',
  [TileType.Seat]: '#6f93b5',
  [TileType.ServingCounter]: '#9aa5ab',
  [TileType.CollectionPoint]: '#12b5ad',
  [TileType.DockDoor]: '#e0b02c',
  [TileType.ColdStore]: '#8fd3ee',
};

export const CATEGORY_COLOURS: Readonly<Record<Category, string>> = {
  [Category.FoodToGo]: '#f08a24',
  [Category.Produce]: '#6cbf4b',
  [Category.Bakery]: '#e0a04a',
  [Category.Dairy]: '#f4f1e4',
  [Category.Chilled]: '#e8836f',
  [Category.Grocery]: '#d9534f',
  [Category.Frozen]: '#8fd3ee',
  [Category.Household]: '#b59be0',
  [Category.ToiletRoll]: '#f3f0f7',
  [Category.Snacks]: '#f6cf45',
  [Category.Alcohol]: '#8e2f4f',
};
