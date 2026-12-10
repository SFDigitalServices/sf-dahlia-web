HABITAT_INFORMATION_SESSION_KEY = 'a2_community_screening.habitat.you_or_anyone_desc'

normalizedHttpUrl = (url) ->
  try
    parsed = new URL(url)
    if parsed.protocol in ['http:', 'https:'] then parsed.href else null
  catch error
    null

# The translation interpolates the URL into a single-quoted href that ng-bind-html parses as
# HTML. The normalized form drops stray whitespace and percent-encodes " < >, but keeps ' in the
# path, which could end the attribute early, so a quote is still rejected. & is escaped so the
# HTML parse can't decode entity-like text into a different URL.
habitatLinkHref = (url) ->
  return null unless url
  href = normalizedHttpUrl(url)
  return null unless href and href.indexOf("'") == -1
  href.replace(/&/g, '&amp;')

# Leaves a placeholder <a> that keeps link styling but goes nowhere.
withoutLinkDestinations = (translatedString) ->
  translatedString.replace(/\s+href\s*=\s*(["'])[^"']*\1/g, '')

habitatInformationSessionDescription = ($translate, listing) ->
  href = habitatLinkHref(listing.Building_Selection_Criteria)
  if href
    $translate.instant(HABITAT_INFORMATION_SESSION_KEY, { url: href })
  else
    withoutLinkDestinations($translate.instant(HABITAT_INFORMATION_SESSION_KEY))

angular.module('dahlia.directives')
.directive 'communityScreeningHeader', ['$translate', ($translate) ->
  replace: true
  scope: true
  templateUrl: 'short-form/directives/community-screening-header.html'

  link: (scope, elem, attrs) ->
    listing = scope.listing
    restriction = listing.Reserved_Community_Requirement
    age = { minAge: listing.Reserved_community_minimum_age }

    switch listing.Reserved_community_type
      when 'Veteran'
        scope.title = $translate.instant('a2_community_screening.veteran.you_or_anyone')
        scope.description = $translate.instant('a2_community_screening.veteran.you_or_anyone_desc')
        scope.labels.communityScreeningYes = $translate.instant('t.yes')
        scope.communityEligibilityErrorMsg.push($translate.instant('error.veteran_anyone'))
      when 'Senior'
        if restriction == 'Entire household'
          scope.title = $translate.instant('a2_community_screening.senior.you_and_everyone')
          scope.description = $translate.instant('a2_community_screening.senior.you_and_everyone_desc', age)
          scope.labels.communityScreeningYes = $translate.instant('a2_community_screening.senior.you_and_everyone_label', age)
          scope.communityEligibilityErrorMsg.push($translate.instant('error.senior_everyone', age))
        else
          scope.title = $translate.instant('a2_community_screening.senior.you_or_anyone')
          scope.description = $translate.instant('a2_community_screening.senior.you_or_anyone_desc', age)
          scope.labels.communityScreeningYes = $translate.instant('a2_community_screening.senior.you_or_anyone_label', age)
          scope.communityEligibilityErrorMsg.push($translate.instant('error.senior_anyone', age))
      when 'Artist Live/Work'
        scope.title = $translate.instant('a2_community_screening.artist.you_or_anyone')
        scope.description = $translate.instant('a2_community_screening.artist.you_or_anyone_desc')
        scope.labels.communityScreeningYes = $translate.instant('t.yes')
        scope.communityEligibilityErrorMsg.push($translate.instant('error.artist_anyone'))
      when 'Accessible Units Only'
        scope.title = $translate.instant('a2_community_screening.accessible_only.you_or_anyone')
        scope.description = $translate.instant('a2_community_screening.accessible_only.you_or_anyone_desc')
        scope.labels.communityScreeningYes = $translate.instant('t.yes')
        scope.communityEligibilityErrorMsg.push($translate.instant('error.accessible_only_anyone'))
      when 'Habitat for Humanity'
        scope.title = $translate.instant('a2_community_screening.habitat.you_or_anyone')
        scope.description = habitatInformationSessionDescription($translate, listing)
        scope.labels.communityScreeningYes = $translate.instant('a2_community_screening.habitat.yes_i_attended')
        scope.communityEligibilityErrorMsg.push($translate.instant('error.habitat'))

]
