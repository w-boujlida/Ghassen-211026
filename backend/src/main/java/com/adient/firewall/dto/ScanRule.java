package com.adient.firewall.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;

@JsonIgnoreProperties(ignoreUnknown = true)
public record ScanRule(Integer length, String prefix, String suffix,
                       Integer fixedPosition, String fixedValue, Integer uniqueFrom,
                       Integer uniqueTo, Boolean allowDuplicates) {
    public ScanRule(Integer length, String prefix, String suffix) {
        this(length, prefix, suffix, null, null, null, null, null);
    }

    public boolean allowsDuplicates() {
        return Boolean.TRUE.equals(allowDuplicates);
    }

    @JsonCreator
    public static ScanRule fromJson(@JsonProperty("length") BigDecimal length,
            @JsonProperty("prefix") String prefix, @JsonProperty("suffix") String suffix,
            @JsonProperty("fixedPosition") Integer fixedPosition,
            @JsonProperty("fixedValue") String fixedValue,
            @JsonProperty("uniqueFrom") Integer uniqueFrom,
            @JsonProperty("uniqueTo") Integer uniqueTo,
            @JsonProperty("allowDuplicates") Boolean allowDuplicates) {
        try {
            return new ScanRule(length == null ? null : length.intValueExact(), prefix, suffix,
                    fixedPosition, fixedValue, uniqueFrom, uniqueTo, allowDuplicates);
        } catch (ArithmeticException e) {
            throw new IllegalArgumentException("La longueur du scan doit être un entier.", e);
        }
    }
}
