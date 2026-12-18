import React, { useEffect, useRef } from "react"
import { FormProvider, useForm } from "react-hook-form"
import { Form, t } from "@bloom-housing/ui-components"
import { Button, Card } from "@bloom-housing/ui-seeds"
import ApplyStepErrorMessage from "./ApplyStepErrorMessage"
import styles from "../../form/components/ListingApplyStepWrapper.module.scss"

interface ApplyStepWrapperProps {
  title: string
  description?: string
  defaultValues: Record<string, unknown>
  onBack: () => void
  onSubmit: (data: Record<string, unknown>) => void
  onSectionCompletionChange: (isComplete: boolean) => void
  children: React.ReactNode
}

const ApplyStepWrapper = ({
  title,
  description,
  defaultValues,
  onBack,
  onSubmit,
  onSectionCompletionChange,
  children,
}: ApplyStepWrapperProps) => {
  const formMethods = useForm({
    mode: "onSubmit",
    reValidateMode: "onChange",
    shouldFocusError: false,
    defaultValues,
  })
  const errorSectionRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (Object.keys(formMethods.formState.errors).length > 0) {
      errorSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
      onSectionCompletionChange(false)
    }
  }, [formMethods.formState.errors, onSectionCompletionChange])

  return (
    <FormProvider {...formMethods}>
      <Card>
        <Card.Section>
          <Button variant="text" className={styles["back-button"]} onClick={onBack}>
            {t("t.back")}
          </Button>
        </Card.Section>
        <Card.Header divider="inset">
          <h1 className={styles["step-title"]}>{t(title)}</h1>
          {description && <p className={styles["step-description"]}>{t(description)}</p>}
        </Card.Header>
        <div ref={errorSectionRef}>
          {Object.keys(formMethods.formState.errors).length > 0 && (
            <ApplyStepErrorMessage
              errorMessage={t("error.formSubmission")}
              onClose={() => formMethods.clearErrors()}
            />
          )}
        </div>
        <Form
          onSubmit={formMethods.handleSubmit(
            (data) => {
              onSectionCompletionChange(true)
              onSubmit(data)
            },
            () => onSectionCompletionChange(false)
          )}
        >
          {children}
          <Card.Footer className={styles["step-footer"]}>
            <Button variant="primary" type="submit">
              {t("t.next")}
            </Button>
          </Card.Footer>
        </Form>
      </Card>
    </FormProvider>
  )
}

export default ApplyStepWrapper
