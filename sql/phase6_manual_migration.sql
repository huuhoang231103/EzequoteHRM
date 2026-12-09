-- =====================================================================
-- HRMEzequote - Phase 6 Manual Migration Script (ChamCongDB)
-- Chay thu cong trong SSMS tren database ChamCongDB.
-- KHONG anh huong toi database HRM goc.
-- =====================================================================
USE ChamCongDB;
GO

-- 1. Bang Quy phep nam (Leave Balances)
IF OBJECT_ID('dbo.tblHrmLeaveBalances', 'U') IS NULL
CREATE TABLE dbo.tblHrmLeaveBalances (
    id INT IDENTITY(1,1) PRIMARY KEY,
    ma_nv NVARCHAR(50) NOT NULL,
    year INT NOT NULL,
    entitled_days FLOAT NOT NULL DEFAULT 12,
    carried_over_days FLOAT NOT NULL DEFAULT 0,
    used_days FLOAT NOT NULL DEFAULT 0,
    notes NVARCHAR(500) NULL,
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_tblHrmLeaveBalances_MaNv_Year UNIQUE (ma_nv, year)
);
GO

-- 2. Bang Luu tru Tai lieu & CV dinh kem (Attachments)
IF OBJECT_ID('dbo.tblHrmAttachments', 'U') IS NULL
CREATE TABLE dbo.tblHrmAttachments (
    id INT IDENTITY(1,1) PRIMARY KEY,
    entity_type NVARCHAR(50) NOT NULL,   -- 'Employee' | 'Contract' | 'Candidate'
    entity_id NVARCHAR(100) NOT NULL,    -- Ma NV hoac ID hop dong / ung vien
    file_name NVARCHAR(255) NOT NULL,
    stored_path NVARCHAR(500) NOT NULL,
    mime_type NVARCHAR(120) NOT NULL DEFAULT 'application/octet-stream',
    file_size BIGINT NOT NULL DEFAULT 0,
    uploaded_by NVARCHAR(100) NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 3. Bang Lich su bien dong & Audit Log
IF OBJECT_ID('dbo.tblHrmAuditLogs', 'U') IS NULL
CREATE TABLE dbo.tblHrmAuditLogs (
    id INT IDENTITY(1,1) PRIMARY KEY,
    actor_ma_nv NVARCHAR(50) NULL,
    actor_name NVARCHAR(150) NULL,
    action NVARCHAR(50) NOT NULL,        -- 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVE' | 'REJECT' | 'TRANSFER'
    entity_type NVARCHAR(50) NOT NULL,   -- 'Employee' | 'Contract' | 'LeaveRequest' | 'Shift' | 'Asset' ...
    entity_id NVARCHAR(100) NULL,
    summary NVARCHAR(MAX) NOT NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
