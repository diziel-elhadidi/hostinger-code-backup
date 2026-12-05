export function transferErrorMessage(error: any, fallback = 'Action failed. Please try again.'): string {
  const code = error?.response?.data?.code;
  const message = error?.response?.data?.message;
  const itemsErrors: string[] = error?.response?.data?.errors?.items ?? [];
  const firstItemError = Array.isArray(itemsErrors) ? itemsErrors[0] : undefined;

  if (code === 'transfer_post_invalid_state') return 'Transfer already posted or invalid state.';
  if (code === 'transfer_receive_invalid_state') return 'Transfer already received or invalid state.';
  if (code === 'insufficient_stock') return 'Not enough stock in source warehouse.';

  const combined = `${message ?? ''} ${firstItemError ?? ''}`.toLowerCase();
  if (combined.includes('insufficient stock')) return 'Not enough stock in source warehouse.';

  return message || firstItemError || fallback;
}
