import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ReviewList } from "@/components/Reviews";
import {
  Badge,
  Card,
  Hair,
  Loading,
  MainButton,
  Note,
  Screen,
  SoftButton,
  T,
  TopBar,
  s,
} from "@/components/ui";
import { azn, bakuWhen } from "@/lib/format";
import { CarPhotos } from "@/components/CarPhotos";
import { IMG } from "@/lib/images";
import {
  carName,
  classOf,
  holdOffer,
  liveOffers,
  offersPath,
  type OffersAnswer,
  type PublicReviews,
} from "@/lib/offers";
import { C, R } from "@/lib/theme";
import type { Prices } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";

/**
 * One ride offer, opened from the offers list, so the traveller can look before choosing: the car and its class, what
 * the class includes, free waiting, the cancel rule, the price, and the company's rating and earlier reviews.
 */
export default function OfferDetail() {
  const { id, request } = useLocalSearchParams<{
    id: string;
    request: string;
  }>();
  const offers = useApi<OffersAnswer>(
    request ? offersPath(String(request)) : null,
    8000,
  );
  const prices = useApi<Prices>("/api/v1/transfers/prices");
  const all = liveOffers(offers.data);
  const now = useNow();
  const o = all.find((x) => x.id === id);
  const reviews = useApi<PublicReviews>(
    o
      ? `/api/v1/companies/${encodeURIComponent(o.company.id)}/reviews?limit=20`
      : null,
  );
  const r = offers.data?.request;
  const cls = classOf(prices.data?.prices, r);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rank = o ? all.indexOf(o) : -1;

  async function choose() {
    if (!o) return;
    setBusy(true);
    setErr(null);
    try {
      await holdOffer(o.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const photo =
    r?.car === "suv" ? IMG.suv : r?.car === "van" ? IMG.van : IMG.sedan;
  const written = (reviews.data?.list ?? []).filter((x) => x.text).length;

  return (
    <Screen
      header={<TopBar title="Offer" />}
      footer={
        o ? (
          <MainButton
            label={`Choose this offer, ${azn(o.total)}`}
            onPress={choose}
            busy={busy}
            a11yHint="Holds the price for you. You check it and pay on the next step."
          />
        ) : null
      }
      pad={0}
      gap={0}
    >
      {offers.loading && !offers.data ? (
        <Loading label="Loading the offer" />
      ) : null}
      {offers.data && !o ? (
        <View style={{ padding: 20 }}>
          <Note>This offer is no longer open. Go back to see the others.</Note>
        </View>
      ) : null}
      {o && r ? (
        <>
          <CarPhotos
            photos={o.car.photos ?? []}
            fallback={
              <View
                style={{
                  backgroundColor: C.sunk,
                  height: 190,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Image
                  source={photo}
                  style={{ width: "86%", height: 170 }}
                  contentFit="contain"
                  accessibilityLabel={`A ${cls?.name ?? "car"} like this one`}
                />
                <View
                  style={{
                    position: "absolute",
                    left: 12,
                    bottom: 10,
                    backgroundColor: "rgba(255,255,255,0.86)",
                    borderRadius: R.pill,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                  }}
                >
                  <T size={11} color={C.muted}>
                    Picture of the class, not this exact car
                  </T>
                </View>
              </View>
            }
          />
          <View style={{ padding: 20, gap: 16 }}>
            <View style={{ gap: 4 }}>
              <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
                {rank === 0 && all.length > 1 ? (
                  <Badge label="Lowest price" tone="gold" />
                ) : null}
                {o.company.sample ? (
                  <Badge label="Sample" tone="quiet" />
                ) : null}
                {o.payOnSite ? (
                  <Badge label="Pay on site possible" tone="ok" />
                ) : null}
              </View>
              <T size={28} w={700} a11y="header">
                {carName(o)}
              </T>
              <T size={15} color={C.muted}>
                {cls
                  ? `${cls.name} · up to ${cls.people} people · ${cls.carYear}`
                  : o.company.name}
              </T>
            </View>
            <View>
              <T size={36} w={700} style={{ letterSpacing: -1 }}>
                {azn(o.total)}
              </T>
              <T size={13} color={C.muted}>
                Price for the whole car
              </T>
            </View>

            <Card style={{ paddingHorizontal: 16 }}>
              {(
                [
                  ["Company", o.company.name],
                  ["Car", carName(o)],
                  ["Class", cls?.name ?? ""],
                  ["Inside", cls?.inside ?? ""],
                  ["Free waiting", `${o.freeWaitMinutes} min`],
                  [
                    "Free cancel",
                    new Date(o.freeCancelUntil).getTime() > now
                      ? `Until ${bakuWhen(o.freeCancelUntil)}`
                      : "No free cancel any more",
                  ],
                  [
                    "Your bags",
                    "The driver saw every bag and its size before this price",
                  ],
                ] as [string, string][]
              )
                .filter(([, v]) => v)
                .map(([k, v], i) => (
                  <View key={k}>
                    {i ? <Hair /> : null}
                    <View
                      style={[
                        s.row,
                        {
                          minHeight: 48,
                          justifyContent: "space-between",
                          gap: 12,
                          paddingVertical: 8,
                        },
                      ]}
                    >
                      <T size={15} color={C.muted}>
                        {k}
                      </T>
                      <T
                        size={15}
                        w={600}
                        style={{ flex: 1, textAlign: "right" }}
                      >
                        {v}
                      </T>
                    </View>
                  </View>
                ))}
            </Card>

            <T size={20} w={700}>{`Reviews of ${o.company.name}`}</T>
            <ReviewList data={reviews.data} fallback={o.company} max={3} />
            {written > 3 ? (
              <SoftButton
                label={`See all ${written} reviews`}
                onPress={() =>
                  router.push({
                    pathname: "/reviews/[id]",
                    params: { id: o.company.id },
                  })
                }
              />
            ) : null}
            {err ? <Note tone="bad">{err}</Note> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
