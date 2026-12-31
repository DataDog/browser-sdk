function flushPromises() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function createFakeRumApi() {
  return {
    init: jest.fn(),
    startView: jest.fn(),
  }
}

let tagCounter = 0

function loadModules() {
  jest.resetModules()
  const { createElement } = require('lwc')
  const { default: DatadogRum } = require('c/datadogRum')
  const { setBeforeSend, whenDatadogRumReady } = require('c/datadogRumApi')
  const { loadScript } = require('lightning/platformResourceLoader')
  const { CurrentPageReference } = require('lightning/navigation')
  // `window.customElements` persists across `jest.resetModules()`, so each fresh `lwc` engine
  // instance needs its own custom element tag name.
  const tagName = `c-datadog-rum-${++tagCounter}`
  return {
    mountComponent: (properties = {}) => {
      const element = createElement(tagName, { is: DatadogRum })
      Object.assign(element, {
        applicationId: 'app-id',
        clientToken: 'client-token',
        ...properties,
      })
      document.body.appendChild(element)
      return element
    },
    setBeforeSend,
    whenDatadogRumReady,
    loadScript,
    CurrentPageReference,
  }
}

describe('c-datadog-rum', () => {
  afterEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild)
    }
    delete window.DD_RUM
    jest.restoreAllMocks()
  })

  describe('buildInitConfiguration', () => {
    it('should include required properties, manual view tracking, and beforeSend while omitting blank values', async () => {
      const { mountComponent, loadScript } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent({
        applicationId: '  app-id  ',
        clientToken: '  client-token  ',
        site: '   ',
        service: '',
        env: undefined,
        version: null,
        remoteConfigurationId: '  ',
        sessionSampleRate: '',
        trackingConsent: '',
        defaultPrivacyLevel: undefined,
        enablePrivacyForActionName: '',
        trackUserInteractions: undefined,
        trackResources: null,
        trackLongTasks: '   ',
        actionNameAttribute: '',
        trustedUrlsReminder: true,
        startAutomaticallyReminder: true,
      })

      await flushPromises()

      expect(fakeRum.init).toHaveBeenCalledTimes(1)
      expect(fakeRum.init).toHaveBeenCalledWith({
        applicationId: 'app-id',
        clientToken: 'client-token',
        trackViewsManually: true,
        beforeSend: expect.any(Function),
      })
    })

    it('should trim string properties, wrap remoteConfigurationId, and convert numeric and boolean values', async () => {
      const { mountComponent, loadScript } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent({
        applicationId: ' app-id ',
        clientToken: ' pub-token ',
        site: ' datadoghq.eu ',
        service: ' sf-service ',
        env: ' prod ',
        version: ' 1.2.3 ',
        remoteConfigurationId: ' rc-123 ',
        sessionSampleRate: '50',
        trackingConsent: ' not-granted ',
        defaultPrivacyLevel: ' mask ',
        enablePrivacyForActionName: 'true',
        trackUserInteractions: true,
        trackResources: 'false',
        trackLongTasks: false,
        actionNameAttribute: ' data-custom-action ',
      })

      await flushPromises()

      expect(fakeRum.init).toHaveBeenCalledWith({
        applicationId: 'app-id',
        clientToken: 'pub-token',
        site: 'datadoghq.eu',
        service: 'sf-service',
        env: 'prod',
        version: '1.2.3',
        remoteConfiguration: { id: 'rc-123' },
        sessionSampleRate: 50,
        trackingConsent: 'not-granted',
        defaultPrivacyLevel: 'mask',
        enablePrivacyForActionName: true,
        trackUserInteractions: true,
        trackResources: false,
        trackLongTasks: false,
        actionNameAttribute: 'data-custom-action',
        trackViewsManually: true,
        beforeSend: expect.any(Function),
      })
    })

    it('should preserve sessionSampleRate when set to 0', async () => {
      const { mountComponent, loadScript } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent({ sessionSampleRate: 0 })
      await flushPromises()

      expect(fakeRum.init.mock.calls[0][0].sessionSampleRate).toBe(0)
    })

    it('should treat non-"true" string booleans as false', async () => {
      const { mountComponent, loadScript } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent({
        enablePrivacyForActionName: 'false',
        trackUserInteractions: 'FALSE',
        trackResources: '0',
        trackLongTasks: 'no',
      })
      await flushPromises()

      const configuration = fakeRum.init.mock.calls[0][0]
      expect(configuration.enablePrivacyForActionName).toBe(false)
      expect(configuration.trackUserInteractions).toBe(false)
      expect(configuration.trackResources).toBe(false)
      expect(configuration.trackLongTasks).toBe(false)
    })
  })

  describe('initialize', () => {
    it('should not load the SDK when applicationId or clientToken is blank', async () => {
      const { mountComponent, loadScript } = loadModules()

      mountComponent({ applicationId: '  ', clientToken: 'token' })
      mountComponent({ applicationId: 'app-id', clientToken: '' })
      await flushPromises()

      expect(loadScript).not.toHaveBeenCalled()
    })

    it('should load the SDK once across multiple instances, start the initial view, and resolve whenDatadogRumReady', async () => {
      const { mountComponent, loadScript, whenDatadogRumReady } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent({ site: 'datadoghq.eu' })
      mountComponent({ site: 'datadoghq.eu' })
      await flushPromises()

      expect(loadScript).toHaveBeenCalledTimes(1)
      expect(loadScript).toHaveBeenCalledWith(expect.anything(), 'datadog_rum_sdk')
      expect(fakeRum.init).toHaveBeenCalledTimes(1)
      const expectedPath = window.location.pathname + window.location.search + window.location.hash
      expect(fakeRum.startView).toHaveBeenCalledTimes(1)
      expect(fakeRum.startView).toHaveBeenCalledWith({
        name: expectedPath,
        url: window.location.href,
      })
      await expect(whenDatadogRumReady()).resolves.toBe(fakeRum)
    })

    it('should retry loading the SDK with an incremented retry query parameter on subsequent navigations', async () => {
      const { mountComponent, loadScript, CurrentPageReference } = loadModules()
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      const fakeRum = createFakeRumApi()
      const loadError = new Error('network error')

      loadScript
        .mockRejectedValueOnce(loadError)
        .mockRejectedValueOnce(loadError)
        .mockImplementationOnce(() =>
          Promise.resolve().then(() => {
            window.DD_RUM = fakeRum
          })
        )

      // First attempt fails on connectedCallback
      mountComponent()
      await flushPromises()

      expect(loadScript).toHaveBeenNthCalledWith(1, expect.anything(), 'datadog_rum_sdk')
      expect(consoleErrorSpy).toHaveBeenCalledWith('Datadog RUM: failed to load the SDK.', loadError)

      // Second attempt retries with ?retry=1 on next navigation and fails again
      CurrentPageReference.emit({ type: 'standard__namedPage', attributes: { pageName: 'home' } })
      await flushPromises()

      expect(loadScript).toHaveBeenNthCalledWith(2, expect.anything(), 'datadog_rum_sdk?retry=1')
      expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

      // Third attempt retries with ?retry=2 on next navigation and succeeds
      CurrentPageReference.emit({ type: 'standard__recordPage', attributes: { recordId: '001' } })
      await flushPromises()

      expect(loadScript).toHaveBeenNthCalledWith(3, expect.anything(), 'datadog_rum_sdk?retry=2')
      expect(fakeRum.init).toHaveBeenCalledTimes(1)
      expect(fakeRum.startView).toHaveBeenCalledTimes(1)
    })
  })

  describe('CurrentPageReference wire', () => {
    it('should start a view on route changes and skip duplicate URLs', async () => {
      const { mountComponent, loadScript, CurrentPageReference } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent()
      await flushPromises()
      expect(fakeRum.startView).toHaveBeenCalledTimes(1)

      // Default NavigationMixin.GenerateUrl stub resolves to 'https://www.example.com'
      CurrentPageReference.emit({ type: 'standard__namedPage', attributes: { pageName: 'accounts' } })
      await flushPromises()

      expect(fakeRum.startView).toHaveBeenCalledTimes(2)
      expect(fakeRum.startView).toHaveBeenLastCalledWith({
        name: 'https://www.example.com',
        url: 'https://www.example.com/',
      })

      // Emitting a route that resolves to the same URL should not start another view
      CurrentPageReference.emit({ type: 'standard__namedPage', attributes: { pageName: 'accounts' } })
      await flushPromises()

      expect(fakeRum.startView).toHaveBeenCalledTimes(2)
    })
  })

  describe('setBeforeSend', () => {
    it('should allow events through when no callback is set and forward to the latest callback when set', async () => {
      const { mountComponent, loadScript, setBeforeSend } = loadModules()
      const fakeRum = createFakeRumApi()
      loadScript.mockImplementation(() => {
        window.DD_RUM = fakeRum
        return Promise.resolve()
      })

      mountComponent()
      await flushPromises()

      const { beforeSend } = fakeRum.init.mock.calls[0][0]
      const event = { type: 'action' }
      const context = { foo: 'bar' }

      expect(beforeSend(event, context)).toBe(true)

      const firstCallback = jest.fn(() => false)
      setBeforeSend(firstCallback)
      expect(beforeSend(event, context)).toBe(false)
      expect(firstCallback).toHaveBeenCalledWith(event, context)

      const secondCallback = jest.fn(() => true)
      setBeforeSend(secondCallback)
      expect(beforeSend(event, context)).toBe(true)
      expect(firstCallback).toHaveBeenCalledTimes(1)
      expect(secondCallback).toHaveBeenCalledWith(event, context)
    })
  })
})
