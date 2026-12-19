import type { WarehouseInventory, StockMovement } from '../../database/schema/index.js';

export interface InventoryItemWithDetails extends WarehouseInventory {
  product: {
    id: string;
    name: string;
    sku: string;
    model: string;
    category: string;
    lowStockThreshold: number;
    isSerialized: boolean;
  };
  warehouse: {
    id: string;
    name: string;
  };
}

export interface StockMovementWithDetails extends StockMovement {
  responsibleUserName: string | null;
  technicianName: string | null;
  product?: {
    id: string;
    name: string;
    sku: string;
  };
  warehouse?: {
    id: string;
    name: string;
  };
}
