import React from "react"
import { t } from "@bloom-housing/ui-components"
import { Card, Heading } from "@bloom-housing/ui-seeds"
import type { RailsListing } from "../../../modules/listings/SharedHelpers"
import ApplyNavbar, { type ApplySectionInfo } from "./ApplyNavbar"
import "./ApplyPageLayout.scss"

interface ApplyPageLayoutProps {
  listing: RailsListing
  sectionMap: ApplySectionInfo[]
  currentSectionName?: string
  completedSections: Record<string, boolean>
  hideLayout?: boolean
  onNavigate: (slug: string) => void
  children: React.ReactNode
}

const ApplyPageLayout = ({
  listing,
  sectionMap,
  currentSectionName,
  completedSections,
  hideLayout,
  onNavigate,
  children,
}: ApplyPageLayoutProps) => (
  <section className="listing-apply-form-section">
    {hideLayout ? (
      <div className="listing-apply-form-minimal-container">{children}</div>
    ) : (
      <div className="listing-apply-form-container">
        <Card className="listing-apply-form-header">
          <Card.Section className="listing-apply-form-header-title">
            <Heading priority={1} className="listing-apply-form-header-heading">
              {t("pageTitle.listingApplication", { listing: listing.Name })}
            </Heading>
          </Card.Section>
          <Card.Section className="listing-apply-form-nav">
            <ApplyNavbar
              sectionMap={sectionMap}
              currentSectionName={currentSectionName}
              completedSections={completedSections}
              onNavigate={onNavigate}
            />
          </Card.Section>
        </Card>
        <Card className="listing-apply-form-content-container">{children}</Card>
      </div>
    )}
  </section>
)

export default ApplyPageLayout
