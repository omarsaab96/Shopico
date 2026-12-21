export const isDriverAssignmentLocked = (order: { fulfillmentType?: string; status: string; statusHistory?: { status: string }[] }) =>
  order.fulfillmentType === "PICKUP" || order.status === "DELIVERED" || Boolean(order.statusHistory?.some(entry => entry.status === "DELIVERED"));
