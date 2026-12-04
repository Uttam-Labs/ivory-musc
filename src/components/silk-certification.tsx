import styles from "@/app/silk-certification.module.css";

export type SilkCertificationSettings = {
  silkCertificationHeading?: string;
  silkCertificationLabels?: string;
};

export function SilkCertification({
  settings,
  compact = false,
  pdp = false,
  quickView = false,
}: {
  settings?: SilkCertificationSettings | null;
  compact?: boolean;
  pdp?: boolean;
  quickView?: boolean;
}) {
  const heading = settings?.silkCertificationHeading?.trim() ?? "CERTIFIED";
  const labels = (settings?.silkCertificationLabels ?? "GOTS, OEKO-TEX Standard 100")
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);

  if (!heading || !labels.length) return null;

  return (
    <div className={`${styles.badge} ${compact ? styles.compact : ""} ${pdp ? styles.pdpBadge : ""} ${quickView ? styles.quickViewBadge : ""}`}>
      <span className={styles.heading}>{heading}</span>
      <span className={styles.labels}>
        {labels.map((label) => (
          <span className={styles.label} key={label}>
            <span aria-hidden="true">✓</span>
            <span className={styles.labelText}>{label}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
