@ui @map
Feature: Explore charging points and live sessions on a map
  Background:
    Given an available charger

  @happy
  Scenario: Select a geographically placed demo charger
    When the visitor opens the live map
    Then the map station status is "Available"
    When the visitor selects the map marker
    Then the map shows station details and a demo location label
    And the map has no browser errors

  @happy
  Scenario: Follow a live session from start and metering through stop
    When the visitor opens the live map
    And the visitor selects the map station
    And the charger starts a session with a 2000 pence hold
    Then the map station status is "Charging"
    When the charger reports cumulative energy "101500" in "Wh"
    Then the map reports session energy "1.500 kWh"
    When the charger stops after delivering 1500 Wh
    Then the map station status is "Finishing"
    And the map no longer shows an active session
    When connector 1 reports "Available"
    Then the map station status is "Available"

  @negative
  Scenario: Search and filter without matching results
    When the visitor opens the live map
    And the visitor searches the map for "missing station"
    Then the map has no matching stations
    When the visitor clears map filters
    And the visitor filters the map by "Charging"
    Then the map has no matching stations
    When the visitor filters the map by "Available"
    Then the map station status is "Available"

  @happy
  Scenario: Search by station location
    When the visitor opens the live map
    And the visitor searches the map for "London"
    Then the map station status is "Available"

  @negative
  Scenario: Display a reserved connector before charging starts
    Given a simulated authorisation reserves the map station
    When the visitor opens the live map
    Then the map station status is "Reserved"

  @negative
  Scenario: Distinguish a faulted charger
    Given the map charger reports a fault
    When the visitor opens the live map
    Then the map station status is "Faulted"

  @error
  Scenario: Show offline status without discarding the last active session
    Given a charging session with a hold of 2000 pence
    And the charger's last contact was 181 seconds ago
    When the visitor opens the live map
    Then the map station status is "Offline"
    When the visitor selects the map station
    Then the map says charging cannot be confirmed

  @error @recovery
  Scenario: Retain a snapshot during an outage and recover automatically
    When the visitor opens the live map
    Then the map station status is "Available"
    When the backend becomes unavailable
    Then the map warns that availability is unconfirmed
    And the last map station remains visible
    When the backend becomes available again
    Then the map clears the update warning

  @error
  Scenario: Explain an initial map API outage
    Given the browser cannot reach the map API
    When the visitor opens the live map
    Then the map explains that no station data is available

  @error
  Scenario: Keep station controls usable when map background tiles fail
    Given map background tiles fail to load
    When the visitor opens the live map
    Then the map reports a background failure
    When the visitor selects the map station
    Then the map shows station details and a demo location label

  @negative
  Scenario: Do not invent coordinates for an unmapped station
    Given the map station has no configured location
    When the visitor opens the live map
    Then the map explains the unmapped station

  @happy
  Scenario: Use the map on a phone-sized screen
    Given the browser uses a mobile viewport
    When the visitor opens the live map
    And the visitor selects the map station
    Then the page fits the mobile viewport
    And the map has no browser errors

  @security
  Scenario: Publish station status without exposing customer data
    Given a charging session with a hold of 2000 pence
    When the visitor opens the live map
    Then the map API contains only public station and session-summary fields
    And the backend map endpoint requires the operator key
