import { describe, expect, test } from "vitest";
import { Order } from "../models/Order";
import { createOrderSchema } from "../validators/orderValidators";

describe("order replacement preference", () => {
  test.each([true, false])("preserves explicit consent: %s", acceptReplacements => {
    const payload = createOrderSchema.parse({ paymentMethod: "CASH_ON_DELIVERY", acceptReplacements });
    const order = new Order({ acceptReplacements: payload.acceptReplacements });
    expect(order.toObject().acceptReplacements).toBe(acceptReplacements);
  });

  test("does not infer consent for requests or older orders without a preference", () => {
    expect(createOrderSchema.parse({ paymentMethod: "CASH_ON_DELIVERY" }).acceptReplacements).toBeUndefined();
    expect(new Order().toObject().acceptReplacements).toBeUndefined();
  });

  test.each(["true", "false", 1, null])("rejects non-boolean consent: %s", acceptReplacements => {
    expect(createOrderSchema.safeParse({ paymentMethod: "CASH_ON_DELIVERY", acceptReplacements }).success).toBe(false);
  });
});
