import type {CartApiQueryFragment} from 'storefrontapi.generated';
import type {CartLayout} from '~/components/CartMain';
import {CartForm, Money, type OptimisticCart} from '@shopify/hydrogen';
import type {CurrencyCode} from '@shopify/hydrogen/storefront-api-types';
import {useEffect, useId, useRef, useState} from 'react';
import {useFetcher} from 'react-router';
import {trackEvent} from '~/lib/analytics';

type CartSummaryProps = {
  cart: OptimisticCart<CartApiQueryFragment | null>;
  layout: CartLayout;
};

export function CartSummary({cart, layout}: CartSummaryProps) {
  const className =
    layout === 'page' ? 'cart-summary-page' : 'cart-summary-aside';
  const summaryId = useId();
  const discountsHeadingId = useId();
  const discountCodeInputId = useId();
  const giftCardHeadingId = useId();
  const giftCardInputId = useId();
  // Shopify reports one allocation per line, so "Collect two: 10% off" would
  // otherwise appear once for each shirt. One row per discount, summed.
  const discounts = Object.values(
    (cart?.discountAllocations ?? []).reduce<
      Record<
        string,
        {label: string; amount: {amount: string; currencyCode: CurrencyCode}}
      >
    >((rows, allocation) => {
      const value = Number(allocation.discountedAmount.amount);
      if (!(value > 0)) return rows;
      const label =
        ('title' in allocation && allocation.title) ||
        ('code' in allocation && allocation.code) ||
        'Discount';
      const previous = rows[label] ? Number(rows[label].amount.amount) : 0;
      rows[label] = {
        label,
        amount: {
          amount: (previous + value).toFixed(2),
          currencyCode: allocation.discountedAmount.currencyCode,
        },
      };
      return rows;
    }, {}),
  );
  // Free shipping is judged on what the shopper pays after the multi-buy
  // discount, which is what Shopify's checkout does.
  const discountedTotal = Number(
    (discounts.length
      ? cart?.cost?.totalAmount?.amount
      : cart?.cost?.subtotalAmount?.amount) ?? 0,
  );

  return (
    <div aria-labelledby={summaryId} className={className}>
      <h4 id={summaryId}>Totals</h4>
      <dl role="group" className="cart-subtotal">
        <dt>Subtotal</dt>
        <dd>
          {cart?.cost?.subtotalAmount?.amount ? (
            <Money data={cart?.cost?.subtotalAmount} />
          ) : (
            '-'
          )}
        </dd>
      </dl>
      {/* The multi-buy discount is applied by Shopify as soon as the cart
          qualifies, so show it here rather than letting it first appear at
          checkout. */}
      {discounts.map((discount, index) => (
        <dl
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          role="group"
          className="cart-subtotal cart-discount-line"
        >
          <dt>{discount.label}</dt>
          <dd>
            −<Money data={discount.amount} />
          </dd>
        </dl>
      ))}
      {discounts.length > 0 && cart?.cost?.totalAmount?.amount ? (
        <dl role="group" className="cart-subtotal cart-total-line">
          <dt>Total</dt>
          <dd>
            <Money data={cart.cost.totalAmount} />
          </dd>
        </dl>
      ) : null}
      <p className="cart-shipping-note">
        Shipping is calculated at checkout. If we cannot ship to your address,
        checkout will say so and you will not be charged.
      </p>
      <FreeShippingProgress subtotal={discountedTotal} />
      <CollectLadderHint quantity={cart?.totalQuantity ?? 0} />

      {/*
        Checkout comes before the code fields, and the code fields are folded
        away behind a link.

        Baymard's checkout research is blunt about this: an open, empty promo
        field makes every shopper without a code feel they are overpaying, and
        sends a measurable share of them off-site coupon hunting — from which
        many never return. Our discounts are automatic (2+ save 10%, 3+ save
        15%), so almost nobody needs this field at all.
        https://baymard.com/blog/checkout-usability-apply-buttons
      */}
      <CartCheckoutActions checkoutUrl={cart?.checkoutUrl} />

      <details className="cart-codes">
        <summary>Have a code?</summary>
        <div className="cart-codes-body">
          <p className="cart-codes-note">
            Most of our discounts apply themselves. This is only for the ones
            that do not.
          </p>
          <CartDiscounts
            discountCodes={cart?.discountCodes}
            discountsHeadingId={discountsHeadingId}
            discountCodeInputId={discountCodeInputId}
          />
          <CartGiftCard
            giftCardCodes={cart?.appliedGiftCards}
            giftCardHeadingId={giftCardHeadingId}
            giftCardInputId={giftCardInputId}
          />
        </div>
      </details>
    </div>
  );
}

/**
 * Collect-more ladder progress. The discount itself is a Shopify automatic
 * discount configured in the store admin (see README LAUNCH TODO) — this is
 * just the nudge.
 */
function CollectLadderHint({quantity}: {quantity: number}) {
  if (quantity <= 0) return null;
  const message =
    quantity === 1
      ? 'Collect one more souvenir and save 10% on both.'
      : quantity === 2
        ? '10% off unlocked. A third town makes it 15%.'
        : '15% off unlocked — the maximum. Well collected.';
  return <p className="cart-ladder-hint">{message}</p>;
}

/** Progress toward the real $75 free-shipping threshold (United States only; Canada pays a flat rate). */
function FreeShippingProgress({subtotal}: {subtotal: number}) {
  const THRESHOLD = 75;
  if (!subtotal) return null;
  const remaining = THRESHOLD - subtotal;
  const pct = Math.min(100, Math.round((subtotal / THRESHOLD) * 100));
  return (
    <div className="cart-shipping-progress">
      <div
        className="cart-shipping-progress-track"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progress toward free shipping"
      >
        <div style={{width: `${pct}%`}} />
      </div>
      <p>
        {remaining > 0
          ? `$${remaining.toFixed(2)} USD away from free US shipping.`
          : 'Free US shipping unlocked. The mail is on us.'}
      </p>
    </div>
  );
}

function CartCheckoutActions({checkoutUrl}: {checkoutUrl?: string}) {
  if (!checkoutUrl) return null;

  return (
    <div className="cart-checkout">
      <a
        className="msc-button cart-checkout-button"
        href={checkoutUrl}
        target="_self"
        onClick={() => trackEvent('begin_checkout')}
      >
        Continue to checkout →
      </a>
      <div className="cart-trust-row">
        <span>30-day returns</span>
        <span>Secure checkout</span>
        <span>Printed to order</span>
      </div>
    </div>
  );
}

function CartDiscounts({
  discountCodes,
  discountsHeadingId,
  discountCodeInputId,
}: {
  discountCodes?: CartApiQueryFragment['discountCodes'];
  discountsHeadingId: string;
  discountCodeInputId: string;
}) {
  const codes: string[] =
    discountCodes
      ?.filter((discount) => discount.applicable)
      ?.map(({code}) => code) || [];

  return (
    <section aria-label="Discounts">
      {/* Have existing discount, display it with a remove option */}
      <dl hidden={!codes.length}>
        <div>
          <dt id={discountsHeadingId}>Discounts</dt>
          <UpdateDiscountForm>
            <div
              className="cart-discount"
              role="group"
              aria-labelledby={discountsHeadingId}
            >
              <code>{codes?.join(', ')}</code>
              &nbsp;
              <button type="submit" aria-label="Remove discount">
                Remove
              </button>
            </div>
          </UpdateDiscountForm>
        </div>
      </dl>

      {/* Show an input to apply a discount */}
      <UpdateDiscountForm discountCodes={codes}>
        <div>
          <label htmlFor={discountCodeInputId} className="sr-only">
            Discount code
          </label>
          <input
            id={discountCodeInputId}
            type="text"
            name="discountCode"
            placeholder="Discount code"
          />
          &nbsp;
          <button type="submit" aria-label="Apply discount code">
            Apply
          </button>
        </div>
      </UpdateDiscountForm>
    </section>
  );
}

function UpdateDiscountForm({
  discountCodes,
  children,
}: {
  discountCodes?: string[];
  children: React.ReactNode;
}) {
  return (
    <CartForm
      route="/cart"
      action={CartForm.ACTIONS.DiscountCodesUpdate}
      inputs={{
        discountCodes: discountCodes || [],
      }}
    >
      {children}
    </CartForm>
  );
}

function CartGiftCard({
  giftCardCodes,
  giftCardHeadingId,
  giftCardInputId,
}: {
  giftCardCodes: CartApiQueryFragment['appliedGiftCards'] | undefined;
  giftCardHeadingId: string;
  giftCardInputId: string;
}) {
  const giftCardCodeInput = useRef<HTMLInputElement>(null);
  const removeButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const previousCardIdsRef = useRef<string[]>([]);
  const giftCardAddFetcher = useFetcher({key: 'gift-card-add'});
  const [removedCardIndex, setRemovedCardIndex] = useState<number | null>(null);

  useEffect(() => {
    if (giftCardAddFetcher.data) {
      if (giftCardCodeInput.current !== null) {
        giftCardCodeInput.current.value = '';
      }
    }
  }, [giftCardAddFetcher.data]);

  useEffect(() => {
    const currentCardIds = giftCardCodes?.map((card) => card.id) || [];

    if (removedCardIndex !== null && giftCardCodes) {
      const focusTargetIndex = Math.min(
        removedCardIndex,
        giftCardCodes.length - 1,
      );
      const focusTargetCard = giftCardCodes[focusTargetIndex];
      const focusButton = focusTargetCard
        ? removeButtonRefs.current.get(focusTargetCard.id)
        : null;

      if (focusButton) {
        focusButton.focus();
      } else if (giftCardCodeInput.current) {
        giftCardCodeInput.current.focus();
      }

      setRemovedCardIndex(null);
    }

    previousCardIdsRef.current = currentCardIds;
  }, [giftCardCodes, removedCardIndex]);

  const handleRemoveClick = (cardId: string) => {
    const index = previousCardIdsRef.current.indexOf(cardId);
    if (index !== -1) {
      setRemovedCardIndex(index);
    }
  };

  return (
    <section aria-label="Gift cards">
      {giftCardCodes && giftCardCodes.length > 0 && (
        <dl>
          <dt id={giftCardHeadingId}>Applied Gift Card(s)</dt>
          {giftCardCodes.map((giftCard) => (
            <dd key={giftCard.id} className="cart-discount">
              <RemoveGiftCardForm
                giftCardId={giftCard.id}
                lastCharacters={giftCard.lastCharacters}
                onRemoveClick={() => handleRemoveClick(giftCard.id)}
                buttonRef={(el: HTMLButtonElement | null) => {
                  if (el) {
                    removeButtonRefs.current.set(giftCard.id, el);
                  } else {
                    removeButtonRefs.current.delete(giftCard.id);
                  }
                }}
              >
                <code>***{giftCard.lastCharacters}</code>
                &nbsp;
                <Money data={giftCard.amountUsed} />
              </RemoveGiftCardForm>
            </dd>
          ))}
        </dl>
      )}

      <AddGiftCardForm fetcherKey="gift-card-add">
        <div>
          <label htmlFor={giftCardInputId} className="sr-only">
            Gift card code
          </label>
          <input
            id={giftCardInputId}
            type="text"
            name="giftCardCode"
            placeholder="Gift card code"
            ref={giftCardCodeInput}
          />
          &nbsp;
          <button
            type="submit"
            disabled={giftCardAddFetcher.state !== 'idle'}
            aria-label="Apply gift card code"
          >
            Apply
          </button>
        </div>
      </AddGiftCardForm>
    </section>
  );
}

function AddGiftCardForm({
  fetcherKey,
  children,
}: {
  fetcherKey?: string;
  children: React.ReactNode;
}) {
  return (
    <CartForm
      fetcherKey={fetcherKey}
      route="/cart"
      action={CartForm.ACTIONS.GiftCardCodesAdd}
    >
      {children}
    </CartForm>
  );
}

function RemoveGiftCardForm({
  giftCardId,
  lastCharacters,
  children,
  onRemoveClick,
  buttonRef,
}: {
  giftCardId: string;
  lastCharacters: string;
  children: React.ReactNode;
  onRemoveClick?: () => void;
  buttonRef?: (el: HTMLButtonElement | null) => void;
}) {
  return (
    <CartForm
      route="/cart"
      action={CartForm.ACTIONS.GiftCardCodesRemove}
      inputs={{
        giftCardCodes: [giftCardId],
      }}
    >
      {children}
      &nbsp;
      <button
        type="submit"
        aria-label={`Remove gift card ending in ${lastCharacters}`}
        onClick={onRemoveClick}
        ref={buttonRef}
      >
        Remove
      </button>
    </CartForm>
  );
}
