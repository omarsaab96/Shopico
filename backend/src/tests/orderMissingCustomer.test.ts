import { afterEach, expect, test, vi } from "vitest";
import { Types } from "mongoose";
import { Order } from "../models/Order";
import { getOrderById } from "../services/orderService";

afterEach(() => vi.restoreAllMocks());

function mockOrder(user: unknown) {
  const order = { user, status: "PENDING" };
  const query = { populate: vi.fn(), then: (resolve: (value: unknown) => unknown) => Promise.resolve(order).then(resolve) };
  query.populate.mockReturnValue(query);
  vi.spyOn(Order, "findOne").mockReturnValue(query as any);
  return order;
}

test("staff can open an order whose populated customer is missing", async () => {
  const order = mockOrder(null);
  await expect(getOrderById(new Types.ObjectId().toString())).resolves.toBe(order);
});

test("a missing customer does not grant a customer access to the order", async () => {
  mockOrder(null);
  await expect(getOrderById(new Types.ObjectId().toString(), new Types.ObjectId())).resolves.toBeNull();
});

test("the owning customer can still open their order", async () => {
  const userId = new Types.ObjectId();
  const order = mockOrder({ _id: userId });
  await expect(getOrderById(new Types.ObjectId().toString(), userId)).resolves.toBe(order);
});
