use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TestPolicyError {
    TargetDenied = 1,
    FuncDenied = 2,
    OverCap = 3,
    Disabled = 4,
    InvalidAmount = 5,
    ProtectLastPasskey = 6,
}

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
#[repr(u32)]
pub enum Error {
    NotAllowed = 1,
}
