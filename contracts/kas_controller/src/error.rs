use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum KasError {
    NotInitialized = 1,
    InitImmutableMismatch = 2,
    Unauthorized = 3,
    FaucetNotConfigured = 4,
    CooldownActive = 5,
    EmergencyStopGlobal = 6,
    EmergencyStopEvent = 7,
    InsufficientAllowance = 8,
    InvalidConfig = 9,
}

impl KasError {
    pub const fn code(self) -> i32 {
        self as i32
    }
}
