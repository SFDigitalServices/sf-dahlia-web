import React from "react"
import { faTriangleExclamation, faXmark } from "@fortawesome/free-solid-svg-icons"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { t } from "@bloom-housing/ui-components"
import { Button } from "@bloom-housing/ui-seeds"
import { CardSection } from "@bloom-housing/ui-seeds/src/blocks/Card"
import { renderInlineMarkup } from "../../../util/languageUtil"
import styles from "../../form/components/ListingApplyStepErrorMessage.module.scss"

interface ApplyStepErrorMessageProps {
  errorMessage: string
  errorNote?: string
  onClose: () => void
}

const ApplyStepErrorMessage = ({
  errorMessage,
  errorNote,
  onClose,
}: ApplyStepErrorMessageProps) => (
  <CardSection className={styles["error-section"]}>
    <div className={styles["error-message"]}>
      <div>
        <FontAwesomeIcon icon={faTriangleExclamation} />
      </div>
      <p>{errorMessage}</p>
      <div>
        <Button variant="text" onClick={onClose} ariaLabel={t("t.close")}>
          <FontAwesomeIcon icon={faXmark} />
        </Button>
      </div>
    </div>
    {errorNote && <div className={styles["error-note"]}>{renderInlineMarkup(errorNote)}</div>}
  </CardSection>
)

export default ApplyStepErrorMessage
