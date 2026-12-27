@protocol @sessions
Feature: Metered charging and simulated settlement
  Background:
    Given an available charger

  @happy
  Scenario Outline: Complete a metered session with integer-money settlement
    Given a charging session with a hold of 2000 pence
    When the charger reports cumulative energy "<reading>" in "<unit>"
    And the charger stops after delivering <energy> Wh
    Then the session is completed with a cost of <cost> pence
    And the settlement is "captured" for <cost> pence
    And there are 1 charging sessions
    Examples:
      | reading | unit | energy | cost |
      | 100000  | Wh   | 0      | 0    |
      | 101500  | Wh   | 1500   | 68   |
      | 112500  | Wh   | 12500  | 563  |
      | 101.5   | kWh  | 1500   | 68   |

  @happy
  Scenario: Retain the agreed tariff after the advertised rate changes
    Given a simulated hold of 2000 pence
    And the current tariff changes to 90 pence per kWh
    When the charger starts the authorised session
    And the charger stops after delivering 1500 Wh
    Then the session is completed with a cost of 68 pence
    And the session tariff is 45 pence per kWh

  @happy @idempotency
  Scenario: Replay a successful start using the same OCPP message ID
    Given a charging session with a hold of 2000 pence
    When the charger replays the original start message
    Then the original transaction ID is returned
    And there are 1 charging sessions

  @negative @idempotency
  Scenario: Reject changed content using a successful message ID
    Given a charging session with a hold of 2000 pence
    When the charger reuses the start message ID with another meter value
    Then the OCPP error is "ProtocolError"
    And there are 1 charging sessions

  @negative
  Scenario: A consumed authorisation cannot create another session
    Given a charging session with a hold of 2000 pence
    When the charger resends the start using a new message ID
    Then the OCPP error is "OccurrenceConstraintViolation"
    And there are 1 charging sessions

  @happy @idempotency
  Scenario Outline: Repeated stops do not settle twice
    Given a charging session with a hold of 2000 pence
    When the charger stops after delivering 1500 Wh
    And the charger repeats the stop using "<message id>"
    Then the session is completed with a cost of 68 pence
    And the settlement is "captured" for 68 pence
    And there are 1 simulated payments
    Examples:
      | message id |
      | the same ID|
      | a new ID   |

  @negative
  Scenario: A conflicting stop cannot change a completed bill
    Given a charging session with a hold of 2000 pence
    When the charger stops after delivering 1500 Wh
    And the charger submits a conflicting final meter
    Then the OCPP error is "PropertyConstraintViolation"
    And the session is completed with a cost of 68 pence

  @negative
  Scenario: A different token cannot stop the transaction
    Given a charging session with a hold of 2000 pence
    When the charger stops with another driver's token
    Then the OCPP error is "SecurityError"
    And the session remains active with meter 100000 Wh
    And the settlement is still authorised

  @negative
  Scenario Outline: Reject messages for an unknown transaction
    When the charger sends OCPP "<action>" with payload:
      """
      <payload>
      """
    Then the OCPP error is "PropertyConstraintViolation"
    And there are 0 charging sessions
    Examples:
      | action          | payload                                                                                                                                |
      | MeterValues     | {"connectorId":1,"transactionId":999,"meterValue":[{"timestamp":"$now","sampledValue":[{"value":"100000"}]}]}                                  |
      | StopTransaction | {"transactionId":999,"meterStop":100000,"timestamp":"$now"}                                                                               |

  @negative
  Scenario Outline: Reject non-billable or invalid cumulative samples
    Given a charging session with a hold of 2000 pence
    When the charger sends an invalid energy sample "<case>"
    Then the OCPP error is "PropertyConstraintViolation"
    And the session remains active with meter 100000 Wh
    And there are 0 stored meter readings
    Examples:
      | case                 |
      | decreasing energy    |
      | negative energy      |
      | nonnumeric energy    |
      | fractional Wh        |
      | excessive energy     |
      | power unit           |
      | phase only           |
      | signed reading       |
      | inlet location       |
      | missing import energy|
      | duplicate totals     |
      | old timestamp        |

  @negative
  Scenario: Roll back an entire meter batch when a later reading fails
    Given a charging session with a hold of 2000 pence
    When the charger submits a partly invalid meter batch
    Then the OCPP error is "PropertyConstraintViolation"
    And the session remains active with meter 100000 Wh
    And there are 0 stored meter readings

  @happy @idempotency
  Scenario: Deduplicate identical readings at the same timestamp
    Given a charging session with a hold of 2000 pence
    When the charger repeats an identical meter reading with a new message ID
    Then the OCPP request succeeds
    And there are 1 stored meter readings

  @negative
  Scenario: Reject conflicting readings at the same timestamp
    Given a charging session with a hold of 2000 pence
    When the charger changes a previously recorded reading at the same timestamp
    Then the OCPP error is "PropertyConstraintViolation"
    And the session remains active with meter 101000 Wh
    And there are 1 stored meter readings

  @negative
  Scenario Outline: Reject invalid final readings
    Given a charging session with a hold of 2000 pence
    When the charger reports cumulative energy "101000" in "Wh"
    And the charger submits a stop with "<case>"
    Then the OCPP error is "PropertyConstraintViolation"
    And the session remains active with meter 101000 Wh
    And the settlement is still authorised
    Examples:
      | case             |
      | lower final meter|
      | old final time   |

  @negative
  Scenario: Reject metering after settlement
    Given a charging session with a hold of 2000 pence
    When the charger stops after delivering 1500 Wh
    And the charger reports cumulative energy "102000" in "Wh"
    Then the OCPP error is "PropertyConstraintViolation"
    And the session is completed with a cost of 68 pence

  @error
  Scenario: Flag settlement that exceeds the simulated hold
    Given a charging session with a hold of 10 pence
    When the charger stops after delivering 1500 Wh
    Then the session is completed with a cost of 68 pence
    And the settlement requires review without capturing money

  @negative
  Scenario: A fault after payment authorisation prevents a session start
    Given a simulated hold of 2000 pence
    When connector 1 reports "Faulted"
    And the charger requests a session with the issued token
    Then the OCPP error is "PropertyConstraintViolation"
    And there are 0 charging sessions

  @recovery
  Scenario: Preserve a fault status when a session ends
    Given a charging session with a hold of 2000 pence
    When connector 1 reports "Faulted"
    And the charger stops after delivering 1500 Wh
    Then the session is completed with a cost of 68 pence
    And the overview shows connector status "Faulted"

  @recovery
  Scenario: Expiry of a used hold does not release an active transaction
    Given a charging session with a hold of 2000 pence
    And the unused authorisation has expired
    When the operator authorises a hold of 2000 pence
    Then the HTTP response is 409
    And the settlement is still authorised
    When the charger stops after delivering 1500 Wh
    Then the settlement is "captured" for 68 pence

  @recovery
  Scenario: Continue the active session after a network reconnect
    Given a charging session with a hold of 2000 pence
    When the charger disconnects and reconnects
    And the charger reports cumulative energy "101500" in "Wh"
    And the charger stops after delivering 1500 Wh
    Then the settlement is "captured" for 68 pence

  @recovery @idempotency
  Scenario: Replay a successful start after a backend restart
    Given a charging session with a hold of 2000 pence
    When the backend restarts and the charger reconnects
    And the charger replays the original start message
    Then the original transaction ID is returned
    And there are 1 charging sessions
    When the charger stops after delivering 1500 Wh
    Then the settlement is "captured" for 68 pence

  @error @fault-injection
  Scenario: Roll back a database failure and allow the same start to be retried
    Given a simulated hold of 2000 pence
    And the next session insert will fail in the database
    When the charger requests a session with the issued token
    Then the OCPP error is "InternalError"
    And there are 0 charging sessions
    And the settlement is still authorised
    When the charger retries the failed OCPP request
    Then the OCPP request succeeds
    And there are 1 charging sessions
