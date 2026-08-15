package com.youthmemory.modules.user.card;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.constraints.NotNull;
import java.io.IOException;
import java.util.Iterator;
import java.util.Set;

/**
 * 更新当前用户名片内置样式与展示开关的请求。
 *
 * <p>自定义背景资源只能由专门的受控媒体绑定流程处理，因此此请求不接受资源主键。</p>
 *
 * @param background 背景样式
 * @param accent 内容强调色
 * @param avatarShape 头像展示形状
 * @param showAvatar 是否展示头像
 * @param showRealNameBadge 是否展示真实姓名徽标
 * @param showBio 是否展示简介
 * @param showCity 是否展示城市
 * @param showGraduationYear 是否展示毕业年份
 * @param showClassName 是否展示班级
 * @param showCurrentStatus 是否展示当前状态
 * @author LJD
 */
@JsonDeserialize(using = UpdateCardStyleRequest.Deserializer.class)
public record UpdateCardStyleRequest(
        @NotNull CardBackground background,
        @NotNull CardAccent accent,
        @NotNull CardAvatarShape avatarShape,
        @NotNull Boolean showAvatar,
        @NotNull Boolean showRealNameBadge,
        @NotNull Boolean showBio,
        @NotNull Boolean showCity,
        @NotNull Boolean showGraduationYear,
        @NotNull Boolean showClassName,
        @NotNull Boolean showCurrentStatus) {

    /**
     * 仅为名片样式更新请求执行严格字段白名单的反序列化器。
     *
     * @author LJD
     */
    public static final class Deserializer extends JsonDeserializer<UpdateCardStyleRequest> {

        private static final Set<String> FIELD_NAMES = Set.of(
                "background",
                "accent",
                "avatarShape",
                "showAvatar",
                "showRealNameBadge",
                "showBio",
                "showCity",
                "showGraduationYear",
                "showClassName",
                "showCurrentStatus");

        /**
         * 解析受字段白名单约束的请求 JSON。
         *
         * @param parser 当前 JSON 解析器
         * @param context Jackson 反序列化上下文
         * @return 解析后的不可变更新请求
         * @throws IOException JSON 不符合字段或值约束时抛出
         * @author LJD
         */
        @Override
        public UpdateCardStyleRequest deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            JsonNode node = parser.getCodec().readTree(parser);
            if (!(node instanceof ObjectNode objectNode)) {
                throw invalid(parser, "请求体必须是 JSON 对象");
            }
            rejectUnknownFields(parser, objectNode);
            return new UpdateCardStyleRequest(
                    readEnum(parser, objectNode, "background", CardBackground.class),
                    readEnum(parser, objectNode, "accent", CardAccent.class),
                    readEnum(parser, objectNode, "avatarShape", CardAvatarShape.class),
                    readBoolean(parser, objectNode, "showAvatar"),
                    readBoolean(parser, objectNode, "showRealNameBadge"),
                    readBoolean(parser, objectNode, "showBio"),
                    readBoolean(parser, objectNode, "showCity"),
                    readBoolean(parser, objectNode, "showGraduationYear"),
                    readBoolean(parser, objectNode, "showClassName"),
                    readBoolean(parser, objectNode, "showCurrentStatus"));
        }

        private static void rejectUnknownFields(JsonParser parser, ObjectNode node) throws JsonMappingException {
            Iterator<String> fieldNames = node.fieldNames();
            while (fieldNames.hasNext()) {
                String fieldName = fieldNames.next();
                if (!FIELD_NAMES.contains(fieldName)) {
                    throw invalid(parser, "不允许字段: " + fieldName);
                }
            }
        }

        private static <T extends Enum<T>> T readEnum(
                JsonParser parser, ObjectNode node, String fieldName, Class<T> enumType) throws JsonMappingException {
            JsonNode value = node.get(fieldName);
            if (value == null || value.isNull()) {
                return null;
            }
            if (!value.isTextual()) {
                throw invalid(parser, fieldName + " 必须是字符串枚举值");
            }
            try {
                return Enum.valueOf(enumType, value.textValue());
            } catch (IllegalArgumentException exception) {
                throw invalid(parser, fieldName + " 包含不支持的枚举值");
            }
        }

        private static Boolean readBoolean(JsonParser parser, ObjectNode node, String fieldName)
                throws JsonMappingException {
            JsonNode value = node.get(fieldName);
            if (value == null || value.isNull()) {
                return null;
            }
            if (!value.isBoolean()) {
                throw invalid(parser, fieldName + " 必须是布尔值");
            }
            return value.booleanValue();
        }

        private static JsonMappingException invalid(JsonParser parser, String message) {
            return JsonMappingException.from(parser, message);
        }
    }
}
