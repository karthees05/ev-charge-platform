@ui @kiosk
Feature: Shared customer touchscreen kiosk
  Background:
    Given a kiosk-controlled virtual charger

  @happy @demo
  Scenario: Select, authorise, charge, stop, download a receipt and clear the kiosk
    When the customer opens the kiosk
    And selects the available kiosk connector
    Then continuing requires explicit tariff agreement
    When the customer agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk confirms charging and displays metered progress
    When the customer stops charging from the kiosk
    Then the kiosk shows the final station-confirmed cost
    When the customer downloads the kiosk receipt
    Then the receipt matches the recorded charging session
    When the customer clears the kiosk session
    Then the kiosk returns to charger selection without previous session data
    And the previous kiosk access is revoked

  @negative @recovery
  Scenario: Explain a simulated payment decline and allow another attempt
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And simulates a declined kiosk payment
    Then the kiosk explains the payment decline without creating a hold
    When the customer authorises the simulated kiosk payment
    Then the kiosk offers a start request
    When the customer clears the kiosk session
    Then the unused kiosk hold is released

  @negative
  Scenario: Refuse start before payment authorisation
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And submits a kiosk start request directly
    Then the kiosk API response is 409
    And no kiosk charging session is created

  @negative @recovery
  Scenario: Show a charger rejection and permit a safe retry
    Given the virtual charger will reject remote starts
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk explains the charger rejection
    And no kiosk charging session is created
    Given the virtual charger will accept remote starts
    When the customer requests charging from the kiosk
    Then the kiosk confirms charging and displays metered progress

  @negative
  Scenario: A different browser cannot read or stop this customer's transaction
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then another browser cannot access this kiosk visit

  @negative
  Scenario: Reject a cross-origin kiosk mutation
    When a foreign website attempts to create a kiosk visit
    Then the kiosk API response is 403
    And no kiosk visit is created

  @negative
  Scenario: Reject an unapproved tariff
    When the customer submits a kiosk visit without tariff consent
    Then the kiosk API response is 400
    And no kiosk visit is created

  @negative
  Scenario: Reject an outdated agreed price
    When the customer submits a kiosk visit quoting an old tariff
    Then the kiosk API response is 409
    And no kiosk visit is created

  @privacy
  Scenario: Inactivity clears a paid visit and releases its unused hold
    Given the kiosk browser clock is controllable
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And leaves the kiosk inactive for 91 seconds
    Then the kiosk returns to charger selection without previous session data
    And the previous kiosk access is revoked
    And the unused kiosk hold is released

  @privacy
  Scenario: Clearing an active visit removes controls without stopping the vehicle
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk confirms charging and displays metered progress
    When the customer leaves and clears the active kiosk controls
    Then the kiosk returns to charger selection without previous session data
    And the previous kiosk access is revoked
    And the vehicle transaction remains active

  @privacy
  Scenario: Completed sessions automatically disappear between customers
    Given the kiosk browser clock is controllable
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk confirms charging and displays metered progress
    When the customer stops charging from the kiosk
    Then the kiosk shows the final station-confirmed cost
    When 31 seconds pass after completion
    Then the kiosk returns to charger selection without previous session data
    And the previous kiosk access is revoked

  @negative
  Scenario: No final receipt is issued before the transaction stops
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests an unfinished kiosk receipt directly
    Then the kiosk API response is 409

  @happy @mobile
  Scenario: Present the kiosk on a tablet-sized screen
    Given the browser uses a tablet viewport
    When the customer opens the kiosk
    Then the kiosk page fits the viewport
    And the kiosk does not collect card or customer details

  @negative
  Scenario: Mark a disconnected charger unavailable for customer selection
    Given the virtual kiosk charger disconnects
    When the customer opens the kiosk
    Then the kiosk connector cannot be selected

  @error @recovery
  Scenario: An unanswered start stays uncertain and is not blindly resent
    Given the virtual station will not answer commands
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk explains an unconfirmed station command
    When the customer repeats the unconfirmed start request directly
    Then only one remote command was sent
    And no kiosk charging session is created

  @negative @recovery
  Scenario: A rejected stop keeps charging visible until a confirmed retry succeeds
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk confirms charging and displays metered progress
    Given the virtual station will reject a stop
    When the customer stops charging from the kiosk
    Then the kiosk explains the charger rejection
    And the vehicle transaction remains active
    Given the virtual station will accept a stop
    When the customer stops charging from the kiosk
    Then the kiosk shows the final station-confirmed cost

  @privacy
  Scenario: A new kiosk tab clears the previous tab without exposing its controls
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And requests charging from the kiosk
    Then the kiosk confirms charging and displays metered progress
    When a new customer opens the kiosk in another tab
    Then the kiosk returns to charger selection without previous session data
    And the previous kiosk access is revoked
    And the vehicle transaction remains active

  @idempotency
  Scenario: Simultaneous start clicks cannot allocate a second transaction
    When the customer opens the kiosk
    And selects the available kiosk connector
    And agrees to the tariff and continues
    And authorises the simulated kiosk payment
    And submits two kiosk start requests simultaneously
    Then the kiosk confirms charging and displays metered progress
    And only one remote command was sent
    And exactly one kiosk charging session exists
