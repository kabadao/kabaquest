use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PoapSbtError {
    TransfersDisabled = 1,
    ApprovalsDisabled = 2,
    AlreadyClaimed = 3,
    MetadataCidInvalid = 4,
    TokenNotFound = 5,
    NotAuthorized = 6,
}
