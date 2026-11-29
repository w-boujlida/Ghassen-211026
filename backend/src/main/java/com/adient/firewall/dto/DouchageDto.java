package com.adient.firewall.dto;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class DouchageDto {
    private DouchageDto() {}
    public record Reference(long id, String pnGalia, String champTravail, int quantite, boolean active) {}
    public record ReferenceRequest(@NotBlank @Size(max = 128) String pnGalia, @Min(1) int quantite) {}
    public record Lot(long id, long referenceId, String pnGalia, String champTravail, int quantite, String operateur,
                      String projet, String ligne, String version, String numeroContenant) {}
    public record LotType(String projet, String ligne, String version) {}
    public record Preparation(String pnGalia, List<LotType> types, List<LotView> lotsAReprendre) {}
    public record Contenant(String numeroContenant, LotView lotAReprendre) {}
    public record LotRequest(@NotBlank @Size(max = 128) String pnGalia, @Min(1) int quantite,
                             @NotBlank @Size(max = 30) String projet,
                             @NotNull @Size(max = 128) String ligne, @NotNull @Size(max = 128) String version,
                             @Positive Long repriseLotId, @NotBlank @Size(max = 128) String numeroContenant) {}
    public record LotView(long id, long referenceId, String pnGalia, int quantite, long avancement, String operateur,
                          String projet, String ligne, String version, String numeroContenant) {}
    public record ValidationLot(LotView lot, LocalDateTime dateValidation) {}
    public record ScanRequest(@Positive long lotId, @NotBlank @Size(max = 512) String scanBrut) {}
    public record Scan(long id, long referenceId, long lotId, String pnGalia, String scanBrut,
                       String champTravail, String resultat, LocalDateTime dateScan, LocalDate datePiece, String operateur,
                       String numeroContenant) {}
    public record ScanView(String resultat, boolean doublon, long avancement, int quantite, LocalDate datePiece, String message,
                           Long resumeLotId, String resumeLotPnGalia, Integer resumeLotQuantity,
                           Long resumeLotAvancement, String resumeLotNumeroContenant) {}
    public record History(List<Scan> scans, long total, int page, int totalPages) {}
    public record LotHistory(long id, long referenceId, String pnGalia, int quantite, long okCount,
                             long nokCount, long melangeCount, long avancement, String operateur, String projet, String ligne,
                             String version, String numeroContenant, LocalDateTime createdAt,
                             LocalDateTime lastScanAt, boolean complete, String status) {}
    public record LotHistoryPage(List<LotHistory> lots, long total, int page, int totalPages) {}
    public record ReportingPn(String pnGalia, long lots, long okCount, long nokCount, long melangeCount) {}
    public record ReportingSummary(long lots, long completeLots, long incompleteLots, long currentLots,
                                   long scans, long okCount, long nokCount, long melangeCount,
                                   List<ReportingPn> topPn) {}
    public record ImportReport(int ajoutees, int doublons, int ignorees, List<String> avertissements) {}
}
