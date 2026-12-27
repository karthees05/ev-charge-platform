@api @authorisation
Feature: Simulated payment authorisation and connector allocation
  Background:
    Given an available charger

  @happy
  Scenario Outline: Reserve an available connector for a driver
    When connector 1 reports "<status>"
    And the operator authorises a hold of 2000 pence
    Then the HTTP response is 201
    And the payment state is "authorised"
    When the charger authorises the issued token
    Then the token is "Accepted"
    Examples:
      | status    |
      | Available |
      | Preparing |

  @negative
  Scenario Outline: Protect operator endpoints
    When the operator requests "<endpoint>" with a "<key>" API key
    Then the HTTP response is 401
    And there are 0 simulated payments
    Examples:
      | endpoint                     | key     |
      | /api/overview                | missing |
      | /api/overview                | invalid |
      | /api/demo/authorisations     | missing |
      | /api/demo/authorisations     | invalid |

  @negative
  Scenario Outline: Reject malformed authorisation input
    When the operator submits an authorisation body:
      """
      <body>
      """
    Then the HTTP response is 400
    And there are 0 simulated payments
    Examples:
      | body                                                        |
      | {}                                                          |
      | {"chargerId":"EVSE-001","holdPence":0}                       |
      | {"chargerId":"EVSE-001","holdPence":-1}                      |
      | {"chargerId":"EVSE-001","holdPence":1.5}                     |
      | {"chargerId":"EVSE-001","holdPence":100001}                  |
      | {"chargerId":"EVSE-001","holdPence":"2000"}                  |
      | {"chargerId":"","holdPence":2000}                           |
      | {"chargerId":"EVSE-001","holdPence":2000,"unexpected":true}   |
      | invalid-json                                                |

  @negative
  Scenario Outline: Require a valid idempotency key
    When the operator submits an authorisation with a "<key>" idempotency key
    Then the HTTP response is 400
    And there are 0 simulated payments
    Examples:
      | key     |
      | missing |
      | too long|

  @negative
  Scenario Outline: Block authorisation on an unavailable connector
    When connector 1 reports "<status>"
    And the operator authorises a hold of 2000 pence
    Then the HTTP response is 409
    And there are 0 simulated payments
    Examples:
      | status        |
      | Charging      |
      | SuspendedEVSE |
      | SuspendedEV   |
      | Finishing     |
      | Reserved      |
      | Unavailable   |
      | Faulted       |

  @negative
  Scenario: Reject an unknown station
    When the operator submits an authorisation body:
      """
      {"chargerId":"UNKNOWN","holdPence":2000}
      """
    Then the HTTP response is 409
    And there are 0 simulated payments

  @negative
  Scenario: Reject a stale station connection
    Given the charger's last contact was 181 seconds ago
    When the operator authorises a hold of 2000 pence
    Then the HTTP response is 409
    And the overview shows the charger as offline

  @happy @idempotency
  Scenario: Replay an authorisation without reserving twice
    When the operator authorises a hold of 2000 pence using key "reservation-1"
    And the operator repeats that authorisation
    Then the HTTP response is 201
    And the same payment is returned
    And there are 1 simulated payments

  @negative @idempotency
  Scenario: Reject changed input under an existing idempotency key
    When the operator authorises a hold of 2000 pence using key "reservation-1"
    And the operator authorises a hold of 3000 pence using key "reservation-1"
    Then the HTTP response is 409
    And there are 1 simulated payments

  @negative @concurrency
  Scenario: Allocate a connector to only one simultaneous customer request
    When two drivers simultaneously request separate authorisations
    Then exactly one authorisation succeeds and the other conflicts
    And there are 1 simulated payments

  @recovery
  Scenario: Release an unused expired hold before accepting a new driver
    Given a simulated hold of 2000 pence
    And the unused authorisation has expired
    When the operator authorises a hold of 2000 pence
    Then the HTTP response is 201
    And the previous payment state is "released"
    And there are 2 simulated payments

  @negative
  Scenario: An expired token cannot start a session
    Given a simulated hold of 2000 pence
    And the unused authorisation has expired
    When the charger authorises the issued token
    Then the token is "Invalid"
    When the charger requests a session with the issued token
    Then the OCPP error is "SecurityError"
    And there are 0 charging sessions

  @negative
  Scenario: An unrecognised token cannot authorise charging
    When the charger sends OCPP "Authorize" with payload:
      """
      {"idTag":"unknown"}
      """
    Then the token is "Invalid"
    When the charger requests a session without an authorised token
    Then the OCPP error is "SecurityError"
    And there are 0 charging sessions
