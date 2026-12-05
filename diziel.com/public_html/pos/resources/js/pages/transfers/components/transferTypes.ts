export type TransferStatus = 'draft' | 'approved' | 'in_transit' | 'received' | 'cancelled';

export interface TransferItem {
  id?: string;
  product_id: string;
  qty: string;
  unit_cost: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  } | null;
}

export interface TransferRecord {
  id: string;
  reference: string;
  status: TransferStatus;
  notes: string | null;
  created_at: string;
  approved_at?: string | null;
  posted_at?: string | null;
  received_at?: string | null;
  from_branch: { id: string; name: string } | null;
  from_warehouse: { id: string; name: string; code: string } | null;
  to_branch: { id: string; name: string } | null;
  to_warehouse: { id: string; name: string; code: string } | null;
  created_by?: { id: string; name: string } | null;
  posted_by?: { id: string; name: string } | null;
  received_by?: { id: string; name: string } | null;
  items?: TransferItem[];
}

export interface BranchLookup {
  id: string;
  name: string;
}

export interface WarehouseLookup {
  id: string;
  name: string;
  code: string;
  is_default?: boolean;
  branch?: { id: string; name: string } | null;
}
