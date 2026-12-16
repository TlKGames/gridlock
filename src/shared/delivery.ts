// Orders on both surfaces use the fleet's catalog. A counter can offer only its own stock.
import { ITEMS, itemIndex, SERVICES } from './packs';
import type { RoverShop } from './packs/types';

export interface OrderCounter { property: boolean; place: number }
export const orderShop = (): RoverShop | undefined => SERVICES.find(s => s.rovers?.shop)?.rovers?.shop;

export function deliveryProduct(id: string, tag?: string, shop = orderShop()) {
  if (!shop?.items.includes(id)) return;
  const item = ITEMS[itemIndex(id)];
  if (!item?.price || (tag !== undefined && !item.sold?.includes(tag))) return;
  return { id, name: item.name, price: item.price, fee: shop.fee, total: item.price + shop.fee };
}
