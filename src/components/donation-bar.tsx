"use client";

import { useEffect, useRef, useState } from "react";

import {
  COMMUNITY_TOKEN,
  DONATION_WALLETS,
  shortenAddress,
} from "@/lib/donations";

const COPIED_MS = 1400;

async function copyAddress(address: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(address);
      return true;
    }
  } catch {
    // Fall through to the textarea copy path.
  }

  const field = document.createElement("textarea");
  field.value = address;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.top = "0";
  field.style.left = "0";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.focus();
  field.select();
  field.setSelectionRange(0, address.length);

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

export function DonationBar() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  async function handleCopy(id: string, address: string) {
    const copied = await copyAddress(address);
    if (!copied) {
      return;
    }

    setCopiedId(id);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
      resetTimerRef.current = null;
    }, COPIED_MS);
  }

  const tokenCopied = copiedId === COMMUNITY_TOKEN.id;

  return (
    <header className="donation-bar">
      <p className="donation-label community-label">{COMMUNITY_TOKEN.label}</p>
      <button
        type="button"
        className={
          tokenCopied
            ? "donation-chip community-token is-copied"
            : "donation-chip community-token"
        }
        title={COMMUNITY_TOKEN.address}
        onClick={() => {
          void handleCopy(COMMUNITY_TOKEN.id, COMMUNITY_TOKEN.address);
        }}
        aria-label={
          tokenCopied
            ? "Community token address copied"
            : `Copy community token address ${COMMUNITY_TOKEN.address}`
        }
      >
        <img
          className="donation-icon"
          src={COMMUNITY_TOKEN.icon}
          alt=""
          width={20}
          height={20}
        />
        <span className="donation-copy">
          <span className="donation-address community-address">
            {tokenCopied ? "Copied" : COMMUNITY_TOKEN.address}
          </span>
        </span>
      </button>
      <div className="donation-list">
        {DONATION_WALLETS.map((wallet) => {
          const copied = copiedId === wallet.id;
          return (
            <button
              key={wallet.id}
              type="button"
              className={copied ? "donation-chip is-copied" : "donation-chip"}
              title={wallet.address}
              onClick={() => {
                void handleCopy(wallet.id, wallet.address);
              }}
              aria-label={
                copied
                  ? `${wallet.name} address copied`
                  : `Copy ${wallet.name} address ${wallet.address}`
              }
            >
              <img
                className="donation-icon"
                src={wallet.icon}
                alt=""
                width={20}
                height={20}
              />
              <span className="donation-copy">
                <span className="donation-ticker">{wallet.ticker}</span>
                <span className="donation-address">
                  {copied ? "Copied" : shortenAddress(wallet.address)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <span className="sr-only" aria-live="polite">
        {copiedId === COMMUNITY_TOKEN.id
          ? "Community token address copied"
          : copiedId
            ? `${DONATION_WALLETS.find((wallet) => wallet.id === copiedId)?.name} address copied`
            : ""}
      </span>
    </header>
  );
}
