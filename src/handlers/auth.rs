use axum::{
    extract::{FromRequestParts, Path, State},
    http::{header::AUTHORIZATION, request::Parts, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{Duration, Utc};
use serde::Serialize;
use std::collections::HashSet;
use tracing::error;

use crate::auth::{self, JwtClaims};
use crate::db;
use crate::models::auth::{
    ChangePasswordRequest, LoginRequest, LoginResponse, UpdateAccountStatusRequest,
    UpdateMyProfileRequest, UserInfo,
};
use crate::state::AppState;

#[derive(Serialize)]
struct AuthError {
    code: &'static str,
    error: String,
}

pub struct AuthUser {
    pub claims: JwtClaims,
}

impl AuthUser {
    pub fn is_admin_or_hr(&self) -> bool {
        let role = self.claims.role.to_lowercase();
        let dept = self
            .claims
            .department_code
            .as_deref()
            .unwrap_or("")
            .to_lowercase();
        role.contains("admin") || role.contains("hr") || dept == "hr"
    }

    pub fn is_leader(&self) -> bool {
        let role = self.claims.role.to_lowercase();
        self.claims.group_leader || role.contains("leader") || role.contains("manager")
    }
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = Response;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");

        let Some(token) = auth_header.strip_prefix("Bearer ").map(str::trim) else {
            return Err((
                StatusCode::UNAUTHORIZED,
                Json(AuthError {
                    code: "UNAUTHORIZED",
                    error: "Missing or invalid Authorization header".to_string(),
                }),
            )
                .into_response());
        };

        match auth::verify_jwt(token, &state.config.jwt_secret) {
            Ok(claims) => Ok(AuthUser { claims }),
            Err(_) => Err((
                StatusCode::UNAUTHORIZED,
                Json(AuthError {
                    code: "UNAUTHORIZED",
                    error: "Invalid or expired token".to_string(),
                }),
            )
                .into_response()),
        }
    }
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> impl IntoResponse {
    let username = req.username.trim();
    if username.is_empty() || req.password.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(AuthError {
                code: "MISSING_FIELDS",
                error: "Vui lòng nhập UserID / Mã NV / Email và mật khẩu".to_string(),
            })),
        );
    }

    let record = match db::find_hrm_account(&state.hrm_pool, username).await {
        Ok(Some(r)) => r,
        Ok(None) => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(serde_json::json!(AuthError {
                    code: "INVALID_CREDENTIALS",
                    error: "Thông tin đăng nhập không chính xác".to_string(),
                })),
            );
        }
        Err(err) => {
            error!(?err, "Database error during login against Ezequotepersonalmanagement");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "AUTH_DB_ERROR",
                    error: "Lỗi hệ thống khi kiểm tra tài khoản".to_string(),
                })),
            );
        }
    };

    if !record.is_active {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!(AuthError {
                code: "ACCOUNT_DISABLED",
                error: "Tài khoản đã bị vô hiệu hóa".to_string(),
            })),
        );
    }

    if !auth::verify_account_password(&req.password, &record.password_hash) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!(AuthError {
                code: "INVALID_CREDENTIALS",
                error: "Thông tin đăng nhập không chính xác".to_string(),
            })),
        );
    }

    let exp = (Utc::now() + Duration::hours(state.config.jwt_ttl_hours.max(1))).timestamp();
    let claims = JwtClaims {
        sub: record.user.username.clone(),
        uid: record.user.id,
        full_name: record.user.full_name.clone(),
        email: record.user.email.clone(),
        ma_nv: record.user.ma_nv.clone(),
        role: record.user.role.clone(),
        department: record.user.department.clone(),
        department_code: record.user.department_code.clone(),
        group_code: record.user.group_code.clone(),
        group_leader: record.user.group_leader,
        exp,
    };

    match auth::sign_jwt(&claims, &state.config.jwt_secret) {
        Ok(token) => (
            StatusCode::OK,
            Json(serde_json::json!(LoginResponse {
                token,
                user: record.user,
            })),
        ),
        Err(err) => {
            error!(?err, "Failed to sign JWT");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "TOKEN_SIGN_ERROR",
                    error: "Không thể tạo phiên đăng nhập".to_string(),
                })),
            )
        }
    }
}

pub async fn me(auth: AuthUser) -> impl IntoResponse {
    Json(UserInfo {
        id: auth.claims.uid,
        username: auth.claims.sub,
        full_name: auth.claims.full_name,
        email: auth.claims.email,
        ma_nv: auth.claims.ma_nv,
        role: auth.claims.role,
        department: auth.claims.department,
        department_code: auth.claims.department_code,
        group_code: auth.claims.group_code,
        group_leader: auth.claims.group_leader,
    })
}

pub async fn get_my_account_profile(
    auth: AuthUser,
    State(state): State<AppState>,
) -> impl IntoResponse {
    let Some(ma_nv) = auth
        .claims
        .ma_nv
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!(AuthError {
                code: "PROFILE_NOT_FOUND",
                error: "Tài khoản chưa gắn Mã nhân viên".to_string(),
            })),
        );
    };

    match db::fetch_account_profiles(&state.hrm_pool, Some(ma_nv)).await {
        Ok(mut rows) if !rows.is_empty() => {
            (StatusCode::OK, Json(serde_json::json!({ "profile": rows.remove(0) })))
        }
        Ok(_) => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!(AuthError {
                code: "PROFILE_NOT_FOUND",
                error: "Không tìm thấy thông tin nhân viên".to_string(),
            })),
        ),
        Err(err) => {
            error!(?err, "Failed to fetch my account profile");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "DB_ERROR",
                    error: format!("Lỗi truy vấn thông tin: {err}"),
                })),
            )
        }
    }
}

pub async fn list_accounts(
    auth: AuthUser,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if auth.is_admin_or_hr() {
        return match db::fetch_account_profiles(&state.hrm_pool, None).await {
            Ok(rows) => (StatusCode::OK, Json(serde_json::json!({ "data": rows }))),
            Err(err) => {
                error!(?err, "Failed to list all accounts");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(serde_json::json!(AuthError {
                        code: "DB_ERROR",
                        error: format!("Lỗi truy vấn danh sách tài khoản: {err}"),
                    })),
                )
            }
        };
    }

    if auth.is_leader() {
        let team_list = match db::fetch_team_ma_nvs(
            &state.hrm_pool,
            auth.claims.ma_nv.as_deref(),
            auth.claims.group_code.as_deref(),
            auth.claims.department_code.as_deref(),
        )
        .await
        {
            Ok(list) => list,
            Err(err) => {
                error!(?err, "Failed to resolve leader team for accounts");
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(serde_json::json!(AuthError {
                        code: "DB_ERROR",
                        error: format!("Lỗi truy vấn nhóm: {err}"),
                    })),
                );
            }
        };

        let allowed: HashSet<String> = team_list.into_iter().map(|s| s.to_uppercase()).collect();
        return match db::fetch_account_profiles(&state.hrm_pool, None).await {
            Ok(mut rows) => {
                rows.retain(|r| allowed.contains(&r.ma_nv.to_uppercase()));
                (StatusCode::OK, Json(serde_json::json!({ "data": rows })))
            }
            Err(err) => {
                error!(?err, "Failed to list team accounts");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(serde_json::json!(AuthError {
                        code: "DB_ERROR",
                        error: format!("Lỗi truy vấn danh sách tài khoản: {err}"),
                    })),
                )
            }
        };
    }

    // Employee: only own account
    let Some(own_ma_nv) = auth
        .claims
        .ma_nv
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return (StatusCode::OK, Json(serde_json::json!({ "data": [] })));
    };

    match db::fetch_account_profiles(&state.hrm_pool, Some(own_ma_nv)).await {
        Ok(rows) => (StatusCode::OK, Json(serde_json::json!({ "data": rows }))),
        Err(err) => {
            error!(?err, "Failed to fetch own account");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "DB_ERROR",
                    error: format!("Lỗi truy vấn tài khoản: {err}"),
                })),
            )
        }
    }
}

pub async fn update_account_status_handler(
    auth: AuthUser,
    State(state): State<AppState>,
    Path(target_ma_nv): Path<String>,
    Json(req): Json<UpdateAccountStatusRequest>,
) -> impl IntoResponse {
    if !auth.is_admin_or_hr() && !auth.is_leader() {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!(AuthError {
                code: "FORBIDDEN",
                error: "Bạn không có quyền quản lý tài khoản".to_string(),
            })),
        );
    }

    let target = target_ma_nv.trim();
    if auth
        .claims
        .ma_nv
        .as_deref()
        .map(|m| m.eq_ignore_ascii_case(target))
        .unwrap_or(false)
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(AuthError {
                code: "CANNOT_MODIFY_SELF",
                error: "Không thể tự khóa tài khoản của chính mình".to_string(),
            })),
        );
    }

    if !auth.is_admin_or_hr() {
        let team_list = match db::fetch_team_ma_nvs(
            &state.hrm_pool,
            auth.claims.ma_nv.as_deref(),
            auth.claims.group_code.as_deref(),
            auth.claims.department_code.as_deref(),
        )
        .await
        {
            Ok(list) => list,
            Err(err) => {
                error!(?err, "Failed to verify leader team");
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(serde_json::json!(AuthError {
                        code: "DB_ERROR",
                        error: format!("Lỗi kiểm tra quyền nhóm: {err}"),
                    })),
                );
            }
        };

        if !team_list.iter().any(|m| m.eq_ignore_ascii_case(target)) {
            return (
                StatusCode::FORBIDDEN,
                Json(serde_json::json!(AuthError {
                    code: "FORBIDDEN",
                    error: "Bạn chỉ có thể quản lý tài khoản trong team của mình".to_string(),
                })),
            );
        }
    }

    match db::update_account_status(&state.hrm_pool, target, req.status).await {
        Ok(_) => (
            StatusCode::OK,
            Json(serde_json::json!({ "ma_nv": target, "status": req.status })),
        ),
        Err(err) => {
            error!(?err, target, "Failed to update Account.Status");
            (
                StatusCode::FORBIDDEN,
                Json(serde_json::json!(AuthError {
                    code: "UPDATE_DENIED",
                    error: format!("Không thể cập nhật trạng thái (kiểm tra quyền UPDATE trên emsflow.dbo.Account): {err}"),
                })),
            )
        }
    }
}

/// PATCH /api/accounts/me/profile - saves own personal/contact overrides in ChamCongDB.dbo.tblProfileOverride.
pub async fn update_my_profile_handler(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<UpdateMyProfileRequest>,
) -> impl IntoResponse {
    let Some(ma_nv) = auth
        .claims
        .ma_nv
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(AuthError {
                code: "NO_MANV",
                error: "Tài khoản chưa gắn mã nhân viên (MaNV)".to_string(),
            })),
        );
    };

    match db::upsert_profile_override(&state.chamcong_pool, ma_nv, &req).await {
        Ok(()) => (
            StatusCode::OK,
            Json(serde_json::json!({ "ok": true, "ma_nv": ma_nv })),
        ),
        Err(err) => {
            error!(?err, ma_nv, "Failed to save profile override");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "DB_ERROR",
                    error: format!("Không lưu được thông tin cá nhân: {err}"),
                })),
            )
        }
    }
}

/// POST /api/accounts/me/password - allows any authenticated user to change their own password.
pub async fn change_my_password_handler(
    auth: AuthUser,
    State(state): State<AppState>,
    Json(req): Json<ChangePasswordRequest>,
) -> impl IntoResponse {
    if req.new_password.trim().len() < 6 {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(AuthError {
                code: "INVALID_PASSWORD",
                error: "Mật khẩu mới phải có ít nhất 6 ký tự".to_string(),
            })),
        );
    }

    let lookup_key = auth
        .claims
        .ma_nv
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&auth.claims.sub);

    let record = match db::find_hrm_account(&state.hrm_pool, lookup_key).await {
        Ok(Some(r)) => r,
        Ok(None) => {
            return (
                StatusCode::NOT_FOUND,
                Json(serde_json::json!(AuthError {
                    code: "NOT_FOUND",
                    error: "Không tìm thấy tài khoản trong emsflow.dbo.Account".to_string(),
                })),
            );
        }
        Err(err) => {
            error!(?err, "Failed to lookup account for password change");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "DB_ERROR",
                    error: format!("Lỗi truy vấn tài khoản: {err}"),
                })),
            );
        }
    };

    if !auth::verify_account_password(&req.current_password, &record.password_hash) {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!(AuthError {
                code: "WRONG_PASSWORD",
                error: "Mật khẩu hiện tại không đúng".to_string(),
            })),
        );
    }

    let hashed = match bcrypt::hash(req.new_password.as_str(), bcrypt::DEFAULT_COST) {
        Ok(h) => h,
        Err(err) => {
            error!(?err, "Failed to hash new password");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!(AuthError {
                    code: "HASH_ERROR",
                    error: "Không mã hóa được mật khẩu mới".to_string(),
                })),
            );
        }
    };

    match db::update_account_password(&state.hrm_pool, record.user.id, &hashed).await {
        Ok(_) => (StatusCode::OK, Json(serde_json::json!({ "ok": true }))),
        Err(err) => {
            error!(?err, account_id = record.user.id, "Failed to update Account.Password");
            (
                StatusCode::FORBIDDEN,
                Json(serde_json::json!(AuthError {
                    code: "UPDATE_DENIED",
                    error: format!("Không thể đổi mật khẩu (kiểm tra quyền UPDATE trên emsflow.dbo.Account): {err}"),
                })),
            )
        }
    }
}
