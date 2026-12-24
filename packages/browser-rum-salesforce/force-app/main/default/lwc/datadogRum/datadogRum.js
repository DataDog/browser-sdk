import { LightningElement, api, wire } from 'lwc'
import { NavigationMixin, CurrentPageReference } from 'lightning/navigation'
import { loadScript } from 'lightning/platformResourceLoader'
import datadogRumSdk from '@salesforce/resourceUrl/datadog_rum_sdk'
import { setDatadogRum, runCustomerBeforeSend } from 'c/datadogRumState'

// Shared by every instance of the component, so the SDK is loaded and initialized once per page
let datadogInitialization
let failedLoadCount = 0
let lastStartedUrl

export default class DatadogRum extends NavigationMixin(LightningElement) {
  @api applicationId
  @api clientToken
  @api site
  @api service
  @api env
  @api version
  @api remoteConfigurationId
  @api sessionSampleRate
  @api trackingConsent
  @api defaultPrivacyLevel
  @api enablePrivacyForActionName
  @api trackUserInteractions
  @api trackResources
  @api trackLongTasks
  @api actionNameAttribute
  // Checkboxes that remind admins of the setup steps (Trusted URLs, "Start automatically"). Not used.
  @api trustedUrlsReminder
  @api startAutomaticallyReminder

  @wire(CurrentPageReference)
  handleCurrentPageReference(pageReference) {
    if (!pageReference) {
      return
    }

    this.initialize()

    if (window.DD_RUM) {
      this.startViewForPageReference(pageReference)
    }
  }

  connectedCallback() {
    this.initialize()
  }

  startViewForPageReference(pageReference) {
    this[NavigationMixin.GenerateUrl](pageReference).then((url) => {
      if (url === lastStartedUrl) {
        return
      }
      lastStartedUrl = url
      window.DD_RUM.startView({ name: url, url: new URL(url, window.location.origin).href })
    })
  }

  initialize() {
    // The required properties are empty while the admin sets up the component
    if (datadogInitialization || isEmpty(this.applicationId) || isEmpty(this.clientToken)) {
      return
    }

    // `loadScript` caches failures by URL, so a retry needs a different URL
    const sdkUrl = failedLoadCount === 0 ? datadogRumSdk : `${datadogRumSdk}?retry=${failedLoadCount}`

    datadogInitialization = loadScript(this, sdkUrl).then(
      () => {
        window.DD_RUM.init(this.buildInitConfiguration())
        lastStartedUrl = window.location.pathname + window.location.search + window.location.hash
        window.DD_RUM.startView({ name: lastStartedUrl, url: window.location.href })
        setDatadogRum(window.DD_RUM)
      },
      (error) => {
        // Retried on the next navigation
        failedLoadCount += 1
        datadogInitialization = undefined
        console.error('Datadog RUM: failed to load the SDK.', error)
      }
    )
  }

  buildInitConfiguration() {
    // Empty properties are left out, so the SDK uses its default values
    const configuration = withoutEmptyValues({
      applicationId: trim(this.applicationId),
      clientToken: trim(this.clientToken),
      site: trim(this.site),
      service: trim(this.service),
      env: trim(this.env),
      version: trim(this.version),
      remoteConfiguration: isEmpty(this.remoteConfigurationId) ? undefined : { id: trim(this.remoteConfigurationId) },
      sessionSampleRate: isEmpty(this.sessionSampleRate) ? undefined : Number(this.sessionSampleRate),
      trackingConsent: trim(this.trackingConsent),
      defaultPrivacyLevel: trim(this.defaultPrivacyLevel),
      enablePrivacyForActionName: toBoolean(this.enablePrivacyForActionName),
      trackUserInteractions: toBoolean(this.trackUserInteractions),
      trackResources: toBoolean(this.trackResources),
      trackLongTasks: toBoolean(this.trackLongTasks),
      actionNameAttribute: trim(this.actionNameAttribute),
    })

    return {
      ...configuration,
      // Salesforce makes the History API readonly, so views are started from the page reference
      trackViewsManually: true,
      // Runs the callback set with `setBeforeSend` from `c/datadogRumApi`
      beforeSend: runCustomerBeforeSend,
    }
  }
}

function withoutEmptyValues(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => !isEmpty(value)))
}

function isEmpty(value) {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

function trim(value) {
  return typeof value === 'string' ? value.trim() : value
}

function toBoolean(value) {
  if (isEmpty(value)) {
    return undefined
  }
  return value === true || value === 'true'
}
