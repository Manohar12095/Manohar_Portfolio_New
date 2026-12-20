import LegalModal from "./LegalModal";

export { PRIVACY_SECTIONS } from "../data/legal";

export default function PrivacyPolicyModal({ open, onClose, showFullPageLink = true }) {
  return (
    <LegalModal
      kind="privacy"
      open={open}
      onClose={onClose}
      showFullPageLink={showFullPageLink}
    />
  );
}
