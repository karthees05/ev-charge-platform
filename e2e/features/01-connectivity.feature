@protocol
Feature: Charger connection and OCPP message handling
  Background:
    Given a clean charging platform

  @happy
  Scenario: Register a charger and maintain its heartbeat
    Given the charger connects using valid credentials
    When the charger sends a boot notification
    Then the boot is accepted with a heartbeat interval of 60 seconds
    When the charger sends a heartbeat
    Then the reply contains a valid current time
    And the overview shows the charger as online

  @happy
  Scenario Outline: Publish each supported connector status
    Given an available charger
    When connector 1 reports "<status>"
    Then the OCPP request succeeds
    And the overview shows connector status "<status>"
    Examples:
      | status        |
      | Available     |
      | Preparing     |
      | Charging      |
      | SuspendedEVSE |
      | SuspendedEV   |
      | Finishing     |
      | Reserved      |
      | Unavailable   |
      | Faulted       |

  @negative
  Scenario Outline: Refuse an unauthorised or incompatible connection
    When the charger attempts a connection with "<condition>"
    Then the WebSocket upgrade returns 401
    Examples:
      | condition          |
      | wrong password     |
      | missing credentials|
      | unknown station    |
      | unsupported version|

  @negative
  Scenario: Refuse a second live connection for the same station
    Given the charger connects using valid credentials
    When the charger attempts another valid connection
    Then the WebSocket upgrade returns 409

  @error
  Scenario Outline: Close malformed WebSocket messages predictably
    Given the charger connects using valid credentials
    When the charger sends a "<kind>" WebSocket message
    Then the socket closes with code <code>
    Examples:
      | kind             | code |
      | invalid JSON     | 1007 |
      | binary           | 1003 |
      | object           | 1002 |
      | response frame   | 1002 |
      | empty message id | 1002 |
      | oversized frame  | 1009 |

  @negative
  Scenario Outline: Reject unsupported OCPP actions without changing sessions
    Given an available charger
    When the charger sends OCPP "<action>" with payload:
      """
      {}
      """
    Then the OCPP error is "NotImplemented"
    And there are 0 charging sessions
    Examples:
      | action      |
      | Reset       |
      | toString    |
      | constructor |

  @negative
  Scenario Outline: Reject invalid message payloads
    Given an available charger
    When the charger sends OCPP "<action>" with payload:
      """
      <payload>
      """
    Then the OCPP error is "FormationViolation"
    Examples:
      | action             | payload                                                         |
      | BootNotification   | {"chargePointVendor":"E2E"}                                     |
      | Heartbeat          | null                                                            |
      | StatusNotification | {"connectorId":2,"status":"Available","errorCode":"NoError"}   |
      | StatusNotification | {"connectorId":1,"status":"Broken","errorCode":"NoError"}      |
      | StartTransaction   | {"connectorId":1,"idTag":"token","meterStart":-1,"timestamp":"$now"} |
      | StartTransaction   | {"connectorId":1,"idTag":"token","meterStart":0,"timestamp":"invalid"} |

  @recovery
  Scenario: Reconnect a charger and continue exchanging heartbeats
    Given an available charger
    When the charger disconnects and reconnects
    And the charger sends a heartbeat
    Then the reply contains a valid current time

  @happy
  Scenario Outline: Apply only relevant station-level status notifications
    Given an available charger
    When connector 0 reports "<reported>"
    Then the overview shows connector status "<expected>"
    Examples:
      | reported    | expected    |
      | Faulted     | Faulted     |
      | Unavailable | Unavailable |
      | Available   | Available   |
