import React from "react"
import { t } from "@bloom-housing/ui-components"
import styles from "./ApplyNavbar.module.scss"

export interface ApplySectionInfo {
  name: string
  stepSlugs: string[]
}

interface ApplyNavbarProps {
  sectionMap: ApplySectionInfo[]
  currentSectionName?: string
  completedSections: Record<string, boolean>
  onNavigate: (slug: string) => void
}

const ApplyNavbar = ({
  sectionMap,
  currentSectionName,
  completedSections,
  onNavigate,
}: ApplyNavbarProps) => {
  const currentSectionIndex = sectionMap.findIndex((section) => section.name === currentSectionName)
  const currentSectionIncomplete = currentSectionName && !completedSections[currentSectionName]

  const isSectionAccessible = (sectionName: string, sectionIndex: number) => {
    if (
      sectionIndex > 0 &&
      sectionMap.slice(0, sectionIndex).every((section) => completedSections[section.name])
    ) {
      return true
    }
    if (!completedSections[sectionName]) return false
    if (currentSectionIncomplete && currentSectionIndex < sectionIndex) return false
    return true
  }

  return (
    <nav aria-label="progress">
      <ol className={styles["progress-nav"]}>
        {sectionMap.map((section, sectionIndex) => {
          const currentSection = currentSectionName === section.name
          const sectionAccessible = isSectionAccessible(section.name, sectionIndex)
          const firstStepSlug = section.stepSlugs[0]
          let className = styles["is-disabled"]
          if (currentSection) className = styles["is-active"]
          if (!currentSection && sectionAccessible) className = styles["is-accessible"]

          let sectionContent = (
            <span
              aria-disabled={true}
              aria-current={false}
              className={styles["progress-nav-item-text"]}
            >
              {t(section.name)}
            </span>
          )
          if (sectionAccessible && firstStepSlug) {
            sectionContent = (
              <button
                type="button"
                aria-disabled={false}
                aria-current={false}
                className={styles["progress-nav-item-text"]}
                onClick={() => onNavigate(firstStepSlug)}
              >
                {t(section.name)}
              </button>
            )
          }
          if (currentSection) {
            sectionContent = (
              <span
                aria-disabled={false}
                aria-current="step"
                className={styles["progress-nav-item-text"]}
              >
                {t(section.name)}
              </span>
            )
          }

          return (
            <li key={section.name} className={`${styles["progress-nav-item"]} ${className}`}>
              {sectionContent}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export default ApplyNavbar
