import { ArrowLeftIcon } from "../icons";
import { ui } from "../ui";

export const BackButton = ({ onBack, label }: { onBack: () => void, label?: string}) => {
  return (
    <button style={ui.backButton} onClick={onBack}>
      <ArrowLeftIcon />
      {label && label}
    </button>
  );
};