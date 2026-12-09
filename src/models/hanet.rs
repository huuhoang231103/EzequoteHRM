use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Hanet sometimes sends `placeID` as an integer (4628) and sometimes as a string ("108").
fn deserialize_optional_string_or_int<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let val = Option::<Value>::deserialize(deserializer)?;
    Ok(match val {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s),
        Some(Value::Number(n)) => Some(n.to_string()),
        Some(other) => Some(other.to_string()),
    })
}

/// Common Hanet webhook payload covering all 4 `data_type` variants:
/// - `log` (CheckinData)
/// - `device` (Device Data)
/// - `person` (Face Data)
/// - `place` (Place Data)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HanetWebhookPayload {
    pub id: String,
    pub data_type: String,
    pub action_type: Option<String>,
    pub date: Option<String>,
    pub time: Option<i64>,
    pub hash: Option<String>,
    pub keycode: Option<String>,

    #[serde(rename = "placeID", default, deserialize_with = "deserialize_optional_string_or_int")]
    pub place_id: Option<String>,
    #[serde(rename = "placeName")]
    pub place_name: Option<String>,

    #[serde(rename = "deviceID")]
    pub device_id: Option<String>,
    #[serde(rename = "deviceName")]
    pub device_name: Option<String>,

    #[serde(rename = "personID")]
    pub person_id: Option<String>,
    #[serde(rename = "personName")]
    pub person_name: Option<String>,
    #[serde(rename = "personTitle")]
    pub person_title: Option<String>,
    #[serde(rename = "personType")]
    pub person_type: Option<i32>,

    #[serde(rename = "aliasID")]
    pub alias_id: Option<String>,
    pub mask: Option<i32>,
    pub detected_image_url: Option<String>,
    pub avatar: Option<String>,
}

impl HanetWebhookPayload {
    /// Returns non-empty `aliasID` trimmed, or `None`.
    pub fn normalized_alias_id(&self) -> Option<String> {
        self.alias_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
    }
}

#[derive(Debug, Serialize)]
pub struct HanetWebhookResponse {
    pub code: i32,
    pub message: String,
}
