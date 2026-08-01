package com.youthmemory.modules.user.service;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import org.springframework.stereotype.Component;

/**
 * 将请求来源 IP 归一为 PostgreSQL INET 可接受的匿名网络地址。
 * IPv4 保留 24 位网络前缀，IPv6 保留 64 位网络前缀；无效输入不落审计地址。
 *
 * @author LJD
 */
@Component
public class OriginIpMasker {

    /**
     * 脱敏一个数字形式的 IPv4 或 IPv6 地址。
     *
     * @param rawAddress Servlet 提供的来源地址，可包含 IPv6 zone-id
     * @return IPv4 {@code /24} 或 IPv6 {@code /64} 网络地址；输入缺失或非法时返回 null
     * @author LJD
     */
    public String mask(String rawAddress) {
        if (rawAddress == null || rawAddress.isBlank()) {
            return null;
        }
        String candidate = rawAddress.trim();
        int zoneIndex = candidate.indexOf('%');
        if (zoneIndex >= 0) {
            if (zoneIndex == 0 || zoneIndex != candidate.lastIndexOf('%')) {
                return null;
            }
            String zone = candidate.substring(zoneIndex + 1);
            candidate = candidate.substring(0, zoneIndex);
            if (!candidate.contains(":")
                    || zone.isEmpty()
                    || !zone.matches("[A-Za-z0-9_.-]+")) {
                return null;
            }
        }
        if (!candidate.matches("[0-9A-Fa-f:.]+")) {
            return null;
        }
        boolean ipv6Syntax = candidate.contains(":");
        byte[] network = ipv6Syntax ? parseIpv6(candidate) : parseIpv4(candidate);
        if (network == null) {
            return null;
        }
        try {
            if (ipv6Syntax) {
                Arrays.fill(network, 8, network.length, (byte) 0);
                return InetAddress.getByAddress(network).getHostAddress() + "/64";
            }
            network[3] = 0;
            return InetAddress.getByAddress(network).getHostAddress() + "/24";
        } catch (UnknownHostException exception) {
            return null;
        }
    }

    private static byte[] parseIpv4(String candidate) {
        String[] octets = candidate.split("\\.", -1);
        if (octets.length != 4) {
            return null;
        }
        byte[] address = new byte[4];
        for (int index = 0; index < octets.length; index++) {
            String octet = octets[index];
            if (octet.isEmpty()
                    || octet.length() > 3
                    || (octet.length() > 1 && octet.charAt(0) == '0')) {
                return null;
            }
            try {
                int value = Integer.parseInt(octet);
                if (value < 0 || value > 255) {
                    return null;
                }
                address[index] = (byte) value;
            } catch (NumberFormatException exception) {
                return null;
            }
        }
        return address;
    }

    private static byte[] parseIpv6(String candidate) {
        String normalized = replaceIpv4Tail(candidate);
        if (normalized == null) {
            return null;
        }

        int compressionIndex = normalized.indexOf("::");
        if (compressionIndex != normalized.lastIndexOf("::")) {
            return null;
        }

        String[] leftGroups;
        String[] rightGroups;
        if (compressionIndex >= 0) {
            leftGroups = splitIpv6Groups(normalized.substring(0, compressionIndex));
            rightGroups = splitIpv6Groups(normalized.substring(compressionIndex + 2));
            if (leftGroups.length + rightGroups.length >= 8) {
                return null;
            }
        } else {
            leftGroups = normalized.split(":", -1);
            rightGroups = new String[0];
            if (leftGroups.length != 8) {
                return null;
            }
        }

        byte[] address = new byte[16];
        for (int index = 0; index < leftGroups.length; index++) {
            if (!writeIpv6Group(address, index, leftGroups[index])) {
                return null;
            }
        }
        int rightStart = 8 - rightGroups.length;
        for (int index = 0; index < rightGroups.length; index++) {
            if (!writeIpv6Group(address, rightStart + index, rightGroups[index])) {
                return null;
            }
        }
        return address;
    }

    private static String replaceIpv4Tail(String candidate) {
        if (!candidate.contains(".")) {
            return candidate;
        }
        int lastColon = candidate.lastIndexOf(':');
        if (lastColon < 0 || candidate.substring(0, lastColon).contains(".")) {
            return null;
        }
        byte[] ipv4 = parseIpv4(candidate.substring(lastColon + 1));
        if (ipv4 == null) {
            return null;
        }
        int high = Byte.toUnsignedInt(ipv4[0]) << 8 | Byte.toUnsignedInt(ipv4[1]);
        int low = Byte.toUnsignedInt(ipv4[2]) << 8 | Byte.toUnsignedInt(ipv4[3]);
        return candidate.substring(0, lastColon)
                + ":" + Integer.toHexString(high)
                + ":" + Integer.toHexString(low);
    }

    private static String[] splitIpv6Groups(String part) {
        return part.isEmpty() ? new String[0] : part.split(":", -1);
    }

    private static boolean writeIpv6Group(byte[] address, int groupIndex, String group) {
        if (group.isEmpty() || group.length() > 4) {
            return false;
        }
        int value = 0;
        for (int index = 0; index < group.length(); index++) {
            int digit = Character.digit(group.charAt(index), 16);
            if (digit < 0) {
                return false;
            }
            value = value << 4 | digit;
        }
        address[groupIndex * 2] = (byte) (value >>> 8);
        address[groupIndex * 2 + 1] = (byte) value;
        return true;
    }
}
