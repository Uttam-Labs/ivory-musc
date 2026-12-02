"use client";

import Image from "next/image";
import Link from "next/link";
import { LoaderCircle, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/format";
import { cartVariantDetails, formatCartAttributeValue } from "@/lib/shopify/cart-display";
import type { Cart } from "@/lib/shopify/types";
import styles from "./cart.module.css";

const CART_KEY = "shopify-cart-id";
const CHECKOUT_CART_KEY = "shopify-checkout-cart-id";
type CartLine = Cart["lines"]["nodes"][number];
const normalizedAttributeKey = (key: string) => key.replace(/^_+/, "").trim().toLowerCase();
const isSampleLine = (line: CartLine) => line.attributes.some((attribute) => normalizedAttributeKey(attribute.key) === "type" && attribute.value.toLowerCase() === "sample");
const sampleOptionAttributes = (line: CartLine) =>
  line.attributes.filter((attribute) => Boolean(attribute.value.trim()) && !/^(?:type|sample size)$/i.test(normalizedAttributeKey(attribute.key)));
const sampleAttributeLabel = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

export type CartPageCopy = {
  loadingText?: string; itemsHeading?: string; singleItemLabel?: string; multipleItemsLabel?: string;
  quantityLabel?: string; summaryEyebrow?: string; summaryHeading?: string; subtotalLabel?: string;
  shippingLabel?: string; shippingValue?: string; totalLabel?: string; taxNote?: string;
  checkoutLabel?: string; checkoutLoadingLabel?: string; secureNote?: string; emptyEyebrow?: string;
  emptyHeading?: string; emptyText?: string; continueLabel?: string;
};
const fallbackCopy: Required<CartPageCopy> = {
  loadingText: "Preparing your shopping bag…", itemsHeading: "Your pieces", singleItemLabel: "item",
  multipleItemsLabel: "items", quantityLabel: "Quantity", summaryEyebrow: "Order summary",
  summaryHeading: "Summary", subtotalLabel: "Subtotal", shippingLabel: "Shipping",
  shippingValue: "Calculated at checkout", totalLabel: "Estimated total",
  taxNote: "Taxes and delivery options are calculated securely at checkout.", checkoutLabel: "Secure checkout",
  checkoutLoadingLabel: "Preparing checkout…", secureNote: "Secure checkout powered by Shopify",
  emptyEyebrow: "Your collection awaits", emptyHeading: "Your shopping bag is empty",
  emptyText: "Discover considered silks selected for timeless garments and interiors.", continueLabel: "Continue shopping",
};

export function CartPage({ content }: { content?: CartPageCopy }) {
  const copy = { ...fallbackCopy, ...content };
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [updatingLines, setUpdatingLines] = useState<string[]>([]);
  const [error, setError] = useState("");
  const loadVersion = useRef(0);
  const changingLines = useRef(new Set<string>());
  const cartMutationFresh = useRef(false);
  const cartMutationTimer = useRef<number | null>(null);

  const markCartMutation = useCallback(() => {
    cartMutationFresh.current = true;
    if (cartMutationTimer.current) window.clearTimeout(cartMutationTimer.current);
    cartMutationTimer.current = window.setTimeout(() => {
      cartMutationFresh.current = false;
    }, 2500);
  }, []);

  const loadCart = useCallback(async () => {
    if (cartMutationFresh.current) return;
    const version = ++loadVersion.current;
    const cartId = window.localStorage.getItem(CART_KEY);
    if (!cartId) {
      setCart(null);
      setLoading(false);
      return;
    }
    try {
      const response = await fetch(`/api/cart?id=${encodeURIComponent(cartId)}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as { cart?: Cart | null };
      if (version !== loadVersion.current) return;
      if (!response.ok || !payload.cart) {
        window.localStorage.removeItem(CART_KEY);
        window.localStorage.removeItem(CHECKOUT_CART_KEY);
        setCart(null);
      } else setCart(payload.cart);
    } catch {
      setError("Your shopping bag could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCart(), 0);
    const onPageShow = () => void loadCart();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void loadCart();
    };
    const checkoutRetryTimers = window.localStorage.getItem(CHECKOUT_CART_KEY)
      ? [window.setTimeout(() => void loadCart(), 1800), window.setTimeout(() => void loadCart(), 5000)]
      : [];
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      checkoutRetryTimers.forEach((retryTimer) => window.clearTimeout(retryTimer));
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadCart]);

  async function changeLine(lineId: string, quantity?: number) {
    if (!cart?.id || changingLines.current.has(lineId)) return;
    changingLines.current.add(lineId);
    setUpdatingLines((current) => [...current, lineId]);
    setError("");
    try {
      const response = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: quantity === undefined ? "remove" : "update",
          cartId: cart.id,
          lineId,
          ...(quantity === undefined ? {} : { quantity }),
        }),
      });
      const payload = (await response.json()) as { cart?: Cart; error?: string };
      if (!response.ok || !payload.cart)
        throw new Error(payload.error || "Your shopping bag could not be updated.");
      markCartMutation();
      loadVersion.current += 1;
      setCart(payload.cart);
      window.dispatchEvent(new CustomEvent("cart:changed", { detail: payload.cart }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Please try again.");
    } finally {
      changingLines.current.delete(lineId);
      setUpdatingLines((current) => current.filter((id) => id !== lineId));
    }
  }

  async function checkout() {
    if (!cart?.id || checkoutLoading) return;
    setCheckoutLoading(true);
    setError("");
    try {
      const response = await fetch("/api/cart/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cartId: cart.id }),
      });
      const payload = (await response.json()) as { checkoutUrl?: string; error?: string };
      if (!response.ok || !payload.checkoutUrl)
        throw new Error(payload.error || "Checkout could not be started.");
      window.localStorage.setItem(CHECKOUT_CART_KEY, cart.id);
      window.location.assign(payload.checkoutUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Please try again.");
      setCheckoutLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        {loading ? (
          <div className={styles.state} role="status">
            <LoaderCircle className={styles.spinner} />
            <p>{copy.loadingText}</p>
          </div>
        ) : cart?.lines.nodes.length ? (
          <div className={styles.layout}>
            <section className={styles.items} aria-label="Shopping bag items">
              <div className={styles.itemsHeading}>
                <h2>{copy.itemsHeading}</h2>
                <span>{cart.totalQuantity} {cart.totalQuantity === 1 ? copy.singleItemLabel : copy.multipleItemsLabel}</span>
              </div>
              {cart.lines.nodes.map((line) => {
                const updating = updatingLines.includes(line.id);
                const sample = isSampleLine(line);
                return (
                  <article className={`${styles.item} ${!line.merchandise.image ? styles.itemNoImage : ""}`} key={line.id}>
                    {line.merchandise.image && (
                      <Link className={styles.image} href={`/products/${line.merchandise.product.handle}`}>
                        <Image
                          src={line.merchandise.image.url}
                          alt={line.merchandise.image.altText || line.merchandise.product.title}
                          fill
                          quality={95}
                          sizes="(max-width: 640px) 112px, 170px"
                        />
                      </Link>
                    )}
                    <div className={styles.itemDetails}>
                      <div className={styles.itemTop}>
                        <div>
                          {sample ? <><h3 className={styles.sampleTitle}>{line.merchandise.product.title}</h3>{sampleOptionAttributes(line).length > 0 && <dl className={styles.sampleOptions}>{sampleOptionAttributes(line).map((attribute) => <div key={attribute.key}><dt>{sampleAttributeLabel(attribute.key)}:</dt><dd>{formatCartAttributeValue(attribute.key, attribute.value)}</dd></div>)}</dl>}</> : <Link href={`/products/${line.merchandise.product.handle}`}><h3>{line.merchandise.product.title}</h3></Link>}
                          {!sample && <dl className={styles.productOptions}>{cartVariantDetails(line.merchandise.selectedOptions, line.merchandise.title, line.attributes).map((detail) => <div key={detail.key}><dt>{detail.key}:</dt><dd>{detail.value}</dd></div>)}</dl>}
                        </div>
                        <button
                          type="button"
                          className={styles.remove}
                          aria-label={`Remove ${line.merchandise.product.title}`}
                          disabled={updating}
                          onClick={() => changeLine(line.id)}
                        >
                          {updating ? <LoaderCircle className={styles.spinner} size={17} /> : <Trash2 size={18} />}
                        </button>
                      </div>
                      <div className={styles.itemBottom}>
                        {sample ? <p className={styles.sampleQuantity}>{copy.quantityLabel}: 1</p> : <div className={styles.quantity} aria-label={`${copy.quantityLabel} selector`}>
                          <button
                            type="button"
                            aria-label={`Decrease ${line.merchandise.product.title} quantity`}
                            disabled={updating || line.quantity <= 1}
                            onClick={() => changeLine(line.id, line.quantity - 1)}
                          ><Minus size={14} /></button>
                          <input
                            key={`${line.id}-${line.quantity}`}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            aria-label={`${copy.quantityLabel} for ${line.merchandise.product.title}`}
                            defaultValue={line.quantity}
                            disabled={updating}
                            onChange={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 6); }}
                            onBlur={(event) => {
                              const nextQuantity = Math.min(999999, Math.max(1, Number.parseInt(event.currentTarget.value, 10) || 1));
                              event.currentTarget.value = String(nextQuantity);
                              if (nextQuantity !== line.quantity) void changeLine(line.id, nextQuantity);
                            }}
                          />
                          <button
                            type="button"
                            aria-label={`Increase ${line.merchandise.product.title} quantity`}
                            disabled={updating}
                            onClick={() => changeLine(line.id, line.quantity + 1)}
                          ><Plus size={14} /></button>
                        </div>}
                        <div className={styles.price}>
                          <strong>{formatMoney(line.cost.totalAmount)}</strong>
                          <span>{line.quantity} × {formatMoney(line.cost.amountPerQuantity)}</span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            <aside className={styles.summary}>
              <p className={styles.summaryEyebrow}>{copy.summaryEyebrow}</p>
              <h2>{copy.summaryHeading}</h2>
              <div className={styles.summaryRow}><span>{copy.subtotalLabel}</span><strong>{formatMoney(cart.cost.subtotalAmount)}</strong></div>
              <div className={styles.summaryRow}><span>{copy.shippingLabel}</span><span>{copy.shippingValue}</span></div>
              <div className={styles.total}><span>{copy.totalLabel}</span><strong>{formatMoney(cart.cost.totalAmount)}</strong></div>
              <p className={styles.note}>{copy.taxNote}</p>
              {error && <p className={styles.error} role="alert">{error}</p>}
              <button className={styles.checkout} type="button" onClick={checkout} disabled={checkoutLoading}>
                {checkoutLoading && <LoaderCircle className={styles.spinner} size={18} />}
                {checkoutLoading ? copy.checkoutLoadingLabel : copy.checkoutLabel}
              </button>
              <p className={styles.secure}>{copy.secureNote}</p>
            </aside>
          </div>
        ) : (
          <section className={styles.empty}>
            <span><ShoppingBag size={31} strokeWidth={1.25} /></span>
            <p className={styles.eyebrow}>{copy.emptyEyebrow}</p>
            <h2>{copy.emptyHeading}</h2>
            <p>{copy.emptyText}</p>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <Link href="/collections/shop">{copy.continueLabel}</Link>
          </section>
        )}
      </div>
    </main>
  );
}
