import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetails, type ProductDetailsSettings } from "@/components/product-details";
import type { ProductGridContent } from "@/components/collection-product-grid";
import type { SilkCertificationSettings } from "@/components/silk-certification";
import { isSanityConfigured } from "@/lib/env";
import { getHiddenProductHandles, isProductHidden } from "@/lib/product-visibility";
import { getProduct, getProductRecommendations } from "@/lib/shopify";
import { sanityFetch } from "@/sanity/lib/client";
import { COLLECTION_PAGE_QUERY, PRODUCT_PAGE_QUERY, SILK_CERTIFICATION_SETTINGS_QUERY } from "@/sanity/lib/queries";

type ProductPageProps = { params: Promise<{ handle: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type ProductPageData = { sections?: Array<({ _type: "productDetailsSettings" } & ProductDetailsSettings) | { _type: "relatedProductsSettings"; heading?: string; productLimit?: number }> } | null;

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> { const { handle } = await params; const [product, hiddenHandles] = await Promise.all([getProduct(handle), getHiddenProductHandles()]); return product && !isProductHidden(product, hiddenHandles) ? { title: product.title, description: product.description.slice(0, 160), openGraph: { images: product.featuredImage ? [product.featuredImage.url] : [] } } : {}; }

export default async function ProductPage({ params, searchParams }: ProductPageProps) {
  const { handle } = await params;
  const [product, hiddenHandles] = await Promise.all([getProduct(handle), getHiddenProductHandles()]);
  if (!product || isProductHidden(product, hiddenHandles)) notFound();
  const [pageData, collectionSettings, certificationSettings, recommendations] = await Promise.all([
    isSanityConfigured ? sanityFetch<ProductPageData>(PRODUCT_PAGE_QUERY) : null,
    isSanityConfigured ? sanityFetch<{ productGridContent?: ProductGridContent } | null>(COLLECTION_PAGE_QUERY) : null,
    isSanityConfigured ? sanityFetch<SilkCertificationSettings>(SILK_CERTIFICATION_SETTINGS_QUERY) : null,
    getProductRecommendations(product.id).catch(() => []),
  ]);
  const detailSettings = pageData?.sections?.find((section) => section._type === "productDetailsSettings") as (({ _type: "productDetailsSettings" } & ProductDetailsSettings) | undefined);
  const relatedSettings = pageData?.sections?.find((section) => section._type === "relatedProductsSettings") as ({ heading?: string; productLimit?: number } | undefined);
  const sampleProductHandle = detailSettings?.sampleProductHandle?.trim() || "sample-proudct";
  const sampleProduct = handle === sampleProductHandle ? null : await getProduct(sampleProductHandle).catch(() => null);
  const raw = await searchParams;
  const initialSelection = Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => typeof value === "string" ? [[key, value]] : []));
  const relatedProducts = [...recommendations]
    .sort(
      (left, right) =>
        Number(left.priceRange.minVariantPrice.amount) -
        Number(right.priceRange.minVariantPrice.amount),
    )
    .slice(0, relatedSettings?.productLimit || 4);
  return <ProductDetails product={product} sampleProduct={sampleProduct} initialSelection={initialSelection} settings={detailSettings} relatedHeading={relatedSettings?.heading?.trim() || "CURATED SELECTION"} relatedProducts={relatedProducts} relatedGridContent={collectionSettings?.productGridContent} certificationSettings={certificationSettings} />;
}
