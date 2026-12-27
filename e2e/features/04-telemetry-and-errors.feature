@mqtt
Feature: Diagnostic telemetry and platform errors
  Background:
    Given an available charger

  @happy
  Scenario: Display valid telemetry without using it for billing
    When the device publishes valid telemetry with power 7.36 kW
    Then the overview eventually shows power 7.36 kW
    And there are 0 charging sessions
    And there are 0 simulated payments
    And the overview shows connector status "Available"

  @negative
  Scenario Outline: Ignore invalid or misaddressed diagnostics
    When the device publishes "<case>" telemetry followed by a valid marker
    Then only the valid marker is persisted
    And there are 0 charging sessions
    And there are 0 simulated payments
    Examples:
      | case            |
      | malformed JSON  |
      | missing fields  |
      | wrong station   |
      | wrong topic     |
      | negative power  |
      | invalid connector|
      | unexpected field|
      | oversized packet|

  @happy @idempotency
  Scenario: Duplicate QoS telemetry cannot create duplicate charges
    Given a charging session with a hold of 2000 pence
    When the device publishes the same telemetry twice
    Then the overview eventually shows power 7.36 kW
    And the session remains active with meter 100000 Wh
    And the settlement is still authorised
    And there are 0 stored meter readings

  @error @fault-injection
  Scenario: Report database unavailability through health without leaking details
    Given the next health query will fail in the database
    When the operator checks platform health
    Then the HTTP response is 500
    And the HTTP error contains no database implementation details
    When the operator checks platform health
    Then the HTTP response is 200

  @happy
  Scenario: Keep sensitive authorisation tokens out of the operator snapshot
    Given a charging session with a hold of 2000 pence
    When the operator reads the platform overview
    Then the overview excludes payment tokens and payment identifiers
