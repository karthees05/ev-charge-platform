@ui
Feature: Observe charging flows in the operator dashboard
  Background:
    Given an available charger

  @happy
  Scenario: Display the empty pilot network
    When the operator opens the dashboard
    Then the dashboard shows the simulation notice
    And the empty-session guidance is visible
    And the connected charger count is "1"
    And the dashboard has no browser errors

  @happy @demo
  Scenario: Watch a complete charge from authorisation to settlement
    When the operator opens the dashboard
    And the charger starts a session with a 2000 pence hold
    Then the dashboard shows an active session
    When the charger reports cumulative energy "101500" in "Wh"
    And the device publishes valid telemetry with power 7.36 kW
    Then the dashboard shows delivered energy "1.50 kWh"
    And the network table shows power "7.36 kW"
    When the charger stops after delivering 1500 Wh
    Then the dashboard shows a completed session costing "£0.68"
    And the simulated revenue is "£0.68"
    And only one session row is visible
    And the dashboard has no browser errors

  @negative
  Scenario: Surface a hold-limit settlement exception
    Given a charging session with a hold of 10 pence
    When the charger stops after delivering 1500 Wh
    And the operator opens the dashboard
    Then the dashboard shows payment status "requires review"
    And the simulated revenue is "£0.00"

  @happy
  Scenario: Mark a station offline after its heartbeat becomes stale
    Given the charger's last contact was 181 seconds ago
    When the operator opens the dashboard
    Then the connected charger count is "0"
    And the network table shows status "Offline"

  @negative
  Scenario: Avoid displaying stale telemetry as live power
    When the device publishes valid telemetry with power 7.36 kW
    And the saved telemetry is 31 seconds old
    And the operator opens the dashboard
    Then the network table shows power "—"

  @error @recovery
  Scenario: Preserve the last snapshot during an outage and recover automatically
    Given a charging session with a hold of 2000 pence
    When the charger stops after delivering 1500 Wh
    And the operator opens the dashboard
    Then the dashboard shows a completed session costing "£0.68"
    When the backend becomes unavailable
    Then the dashboard shows an availability error
    And the last successful session remains visible
    When the backend becomes available again
    Then the dashboard clears the availability error
    And only one session row is visible

  @error
  Scenario: Explain an initial backend outage
    When the backend becomes unavailable
    And the operator opens the dashboard
    Then the dashboard shows an availability error
    And the connected charger count is "—"

  @happy @mobile
  Scenario: Inspect the charging network on a mobile viewport
    Given the browser uses a mobile viewport
    When the operator opens the dashboard
    Then the dashboard shows the simulation notice
    And the network table shows status "Available"
    And the page fits the mobile viewport

  @negative
  Scenario: The dashboard proxy exposes only its permitted read endpoint
    When the operator requests an unsupported dashboard proxy endpoint
    Then the HTTP response is 404

  @happy
  Scenario: Keep the operator API credential out of browser responses
    When the operator opens the dashboard
    Then browser-facing responses do not contain the operator API credential
