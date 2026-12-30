import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrderStatus } from "@/components/checkout/order-status";
import { getOrCreatePaymentLink, getStoreOrderStatus, paymentLinkForNewOrder, type StoreOrderStatus } from "@/lib/crm/orders";
import { crmPost } from "@/lib/crm/client";
import { CRM_ORDER_STATUSES } from "@/lib/crm/types";
import { paymentBalance } from "@/lib/checkout/payment-balance";

const orderId = "italino-b3e83870-8914-4f4e-8010-bdc7fd31aabc";
const detail = {
  externalId: orderId, number: "UA-1", status: "processing", totalAmount: "450.00",
  currency: "UAH", createdAt: "2026-12-10T12:00:00Z", updatedAt: "2026-12-10T12:00:00Z",
  payments: [], items: [], customer: { email: "private@example.test" },
};
const payment = { status: "paid", currency: "UAH", amount: "450.00", paidAt: detail.createdAt };
const link = {
  currency: "UAH", amount: "450.00", provider: "rozetkapay", expiresAt: null,
  checkoutUrl: "https://buy.rozetkapay.com/order/test", returnUrl: "https://italino.shop/order/" + orderId,
};
const mockFetch = vi.fn();
const reply = (data: unknown) => mockFetch.mockResolvedValueOnce(Response.json({data}));

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
  vi.stubEnv("SITE_URL","https://italino.shop");
  vi.stubEnv("OBRIYM_API_URL","https://crm.test");
  vi.stubEnv("OBRIYM_API_TOKEN","test");
});
afterEach(() => { vi.useRealTimers(); });

describe("order detail and payment eligibility", () => {
  it.each([...CRM_ORDER_STATUSES, "some_future_state"])("renders %s using the embedded payment snapshot", async (status) => {
    reply({...detail,status});
    const order = await getStoreOrderStatus(orderId);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(order)).not.toContain("private@example.test");
    expect(order.transactionId).not.toContain(orderId);
    render(<OrderStatus initialOrder={order} freeShipping={false} />);
    const heading = screen.getByRole("heading",{level:1});
    expect(heading.textContent).toBeTruthy();
    if (status === "some_future_state") {
      expect(order.canPay).toBe(false);
      expect(heading.textContent).toContain("уточнюється");
    }
  });

  it("only calls the payments endpoint when the field is absent",async()=>{
    reply({...detail,payments:undefined});
    reply([{...payment,amount:"150.01"},{...payment,amount:"299.99"}]);
    expect(await getStoreOrderStatus(orderId)).toMatchObject({paymentStatus:"paid",paidAmount:450,remainingAmount:0,canPay:false});
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(String(mockFetch.mock.calls[1][0])).toContain("/payments");
  });

  it.each([
    ["partially_paid",[{...payment,amount:"100.01"}]],
    ["refunded",[{...payment,status:"refunded"}]],
    ["partially_refunded",[{...payment,status:"partially_refunded",refundedAmount:"12.30"}]],
    ["partially_refunded",[payment,{...payment,status:"refunded"}]],
    ["authorized",[{status:"authorized"}]],
    ["unknown",[{status:"paid"}]],
    ["unknown",[{...payment,currency:"EUR"}]],
    ["unknown",null],
  ] as const)("blocks a full charge and receipt when %s",async(status,payments)=>{
    reply({...detail,payments});
    const order = await getStoreOrderStatus(orderId);
    expect(order.paymentStatus).toBe(status);
    expect(order.canPay).toBe(false);
    if (status === "partially_paid") {
      expect(order.remainingAmount).toBe(349.99);
      expect(order.paidAmount).toBe(100.01);
    }
    render(<OrderStatus initialOrder={order} freeShipping={false}/>);
    expect(screen.queryByText("Квитанція про оплату")).toBeNull();
    expect(screen.queryByText("Перейти до оплати")).toBeNull();
    reply({...detail,payments});
    await expect(getOrCreatePaymentLink(orderId)).rejects.toMatchObject({code:"PAYMENT_NOT_AVAILABLE"});
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("reuses a matching active link and reads detail once", async () => {
    reply(detail);
    reply(link);
    expect(await getOrCreatePaymentLink(orderId)).toEqual(link);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    {provider:"other"}, {currency:"EUR"}, {amount:"50.00"}, {returnUrl:null}, {expiresAt:"2001-01-01"},
    {checkoutUrl:"https://other.example.test"}, {checkoutUrl:"http://buy.rozetkapay.com"},
  ])("replaces a mismatched link and refuses a mismatched replacement %o", async (changed) => {
    reply(detail);
    reply({...link,...changed});
    reply(link);
    expect(await getOrCreatePaymentLink(orderId)).toEqual(link);
    expect(mockFetch.mock.calls[2][1].method).toBe("POST");
    reply({...link,...changed});
    await expect(paymentLinkForNewOrder(orderId,450)).rejects.toMatchObject({code:"INVALID_PAYMENT_LINK"});
  });

  it("preserves the CRM error code for idempotency decisions", async () => {
    mockFetch.mockResolvedValueOnce(Response.json({error:{code:"IDEMPOTENCY_CONFLICT"}},{status:409}));
    await expect(crmPost("orders",{})).rejects.toMatchObject({status:409,code:"IDEMPOTENCY_CONFLICT"});
  });
});

it("polls only when visible, waits for completion and backs off after a failure",async()=>{
  vi.useFakeTimers();
  const visibility = vi.spyOn(document,"hidden","get").mockReturnValue(true);
  const order: StoreOrderStatus = {
    ...detail, orderId, transactionId:"analytic-id", orderStatus:"processing",
    ...paymentBalance([], "processing", 45000, "UAH"),
  };
  let release!: (response: Response) => void;
  mockFetch.mockReturnValueOnce(new Promise<Response>(resolve=>{release=resolve;}));
  render(<OrderStatus initialOrder={order} freeShipping={false}/>);
  const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  await tick(30000);
  expect(mockFetch).not.toHaveBeenCalled();
  visibility.mockReturnValue(false);
  fireEvent(document,new Event("visibilitychange"));
  await tick(0);
  await tick(60000);
  expect(mockFetch).toHaveBeenCalledTimes(1);
  await act(async()=> { release(Response.json({error:"offline"},{status:503})); });
  await tick(15000);
  expect(mockFetch).toHaveBeenCalledTimes(1);
  mockFetch.mockResolvedValueOnce(Response.json({...order,orderStatus:"ready_to_ship"}));
  await tick(15000);
  expect(mockFetch).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("heading",{level:1}).textContent).toContain("Готове до відправлення");
});
