package com.youthmemory.modules.user.service;

import java.net.Inet6Address;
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
            candidate = candidate.substring(0, zoneIndex);
        }
        if (!candidate.matches("[0-9A-Fa-f:.]+")) {
            return null;
        }
        try {
            InetAddress address = InetAddress.getByName(candidate);
            byte[] network = address.getAddress();
            if (address instanceof Inet6Address) {
                Arrays.fill(network, 8, network.length, (byte) 0);
                return InetAddress.getByAddress(network).getHostAddress() + "/64";
            }
            network[3] = 0;
            return InetAddress.getByAddress(network).getHostAddress() + "/24";
        } catch (UnknownHostException exception) {
            return null;
        }
    }
}
