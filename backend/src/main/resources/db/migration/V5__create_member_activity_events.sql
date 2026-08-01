-- 成员动态只记录受控事件事实，不保存联系方式、留言或位置快照。
-- 手工回滚（仅限无需保留事件数据的非生产环境）：
-- DROP TRIGGER trg_member_activity_events_guard_update ON member_activity_events;
-- DROP TRIGGER trg_member_activity_events_block_delete ON member_activity_events;
-- DROP FUNCTION trg_guard_member_activity_event_update();
-- DROP TABLE member_activity_events;
CREATE TABLE member_activity_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID NOT NULL,
    activity_type VARCHAR(48) NOT NULL,
    visibility_scope VARCHAR(24) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    suppressed_at TIMESTAMPTZ,
    CONSTRAINT fk_member_activity_events_actor
        FOREIGN KEY (actor_user_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_member_activity_events_type CHECK (
        activity_type IN (
            'PROFILE_PUBLISHED',
            'PROFILE_UPDATED',
            'PROFILE_VISIBILITY_UPDATED',
            'CONTACTS_UPDATED',
            'AVATAR_UPDATED',
            'FOOD_MAP_JOINED',
            'FOOD_MAP_STATUS_CHANGED',
            'FOOD_MAP_UPDATED'
        )
    ),
    CONSTRAINT ck_member_activity_events_scope CHECK (
        visibility_scope IN ('DIRECTORY', 'FOOD_MAP', 'ANY_MEMBER_SURFACE')
    ),
    CONSTRAINT ck_member_activity_events_suppressed CHECK (
        suppressed_at IS NULL OR suppressed_at >= created_at
    )
);

CREATE INDEX idx_member_activity_events_visible
    ON member_activity_events(created_at DESC, id DESC)
    WHERE suppressed_at IS NULL;

CREATE INDEX idx_member_activity_events_actor_scope
    ON member_activity_events(actor_user_id, visibility_scope, created_at DESC)
    WHERE suppressed_at IS NULL;

CREATE TRIGGER trg_member_activity_events_block_delete
    BEFORE DELETE ON member_activity_events
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

CREATE FUNCTION trg_guard_member_activity_event_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.suppressed_at IS NULL
       AND NEW.suppressed_at IS NOT NULL
       AND NEW.id IS NOT DISTINCT FROM OLD.id
       AND NEW.actor_user_id IS NOT DISTINCT FROM OLD.actor_user_id
       AND NEW.activity_type IS NOT DISTINCT FROM OLD.activity_type
       AND NEW.visibility_scope IS NOT DISTINCT FROM OLD.visibility_scope
       AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION
        'member_activity_events UPDATE is not allowed except the first permanent suppression';
END;
$$;

CREATE TRIGGER trg_member_activity_events_guard_update
    BEFORE UPDATE ON member_activity_events
    FOR EACH ROW EXECUTE FUNCTION trg_guard_member_activity_event_update();

COMMENT ON TABLE member_activity_events IS '可信成员动态事件；仅保存受控类型和可见范围，不保存敏感业务快照';
COMMENT ON COLUMN member_activity_events.id IS '成员动态事件主键';
COMMENT ON COLUMN member_activity_events.actor_user_id IS '产生事件的成员 ID';
COMMENT ON COLUMN member_activity_events.activity_type IS '受控动态类型';
COMMENT ON COLUMN member_activity_events.visibility_scope IS '事件依赖的当前公开表面';
COMMENT ON COLUMN member_activity_events.created_at IS '事件创建时间';
COMMENT ON COLUMN member_activity_events.suppressed_at IS '隐私收回或治理操作后的永久抑制时间';
