package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.QualityRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Locale;

@Service
@RequiredArgsConstructor
@Transactional("oracleTransactionManager")
public class DouchageService {
    private final DouchageRepository repo;

    public Reference save(Long id, ReferenceRequest request) {
        String pn = DouchageRules.pn(request.pnGalia());
        String champ = pn.substring(1, 13);
        if (request.quantite() < 1) throw new IllegalArgumentException("La quantite doit etre positive.");
        repo.byChamp(champ).ifPresent(existing -> {
            if (id == null || existing.id() != id) throw new IllegalArgumentException("Ce champ de travail existe deja.");
        });
        if (id == null) return repo.reference(repo.insertReference(pn, champ, request.quantite()), false);
        Reference ref = active(id);
        if (!ref.champTravail().equalsIgnoreCase(champ) && repo.used(id)) {
            throw new IllegalArgumentException("Une reference utilisee ne peut pas changer de champ de travail.");
        }
        repo.updateReference(id, pn, champ, request.quantite());
        return repo.reference(id, false);
    }

    public void delete(long id) {
        active(id);
        repo.deleteReference(id);
    }

    public Preparation prepare(String value, String operator) {
        String pn = DouchageRules.pn(value);
        String actor = DouchageRules.operator(operator);
        var types = repo.catalogueTypes(pn);
        if (types.isEmpty()) throw new IllegalArgumentException("PN GALIA introuvable dans le catalogue Projets.");
        var reference = repo.byChamp(pn.substring(1, 13));
        if (reference.isPresent() && !reference.get().pnGalia().equalsIgnoreCase(pn)) {
            throw new IllegalArgumentException("Ce PN partage les 12 caracteres de controle avec une autre reference. Verifiez les references avant de doucher.");
        }
        if (reference.isPresent() && !reference.get().active()) {
            throw new IllegalArgumentException("Cette reference est archivee. Contactez un administrateur.");
        }
        var resumes = new ArrayList<LotView>();
        if (reference.isPresent()) {
            for (Lot lot : repo.unfinishedLots(reference.get().id(), actor)) {
                if (types.contains(new LotType(lot.projet(), lot.ligne(), lot.version()))) {
                    LotView view = view(lot);
                    if (view.avancement() < view.quantite()) resumes.add(view);
                }
            }
        }
        return new Preparation(pn, types, java.util.List.copyOf(resumes));
    }

    public Contenant resolveContenant(String value, String pnGalia, String operator) {
        String code = DouchageRules.contenant(value);
        Preparation preparation = prepare(pnGalia, operator);
        var previous = repo.byContenant(code);
        if (previous.isEmpty()) return new Contenant(code, null);
        Lot lot = previous.get();
        validateResume(lot, preparation.pnGalia(), DouchageRules.operator(operator));
        if (!preparation.types().contains(new LotType(lot.projet(), lot.ligne(), lot.version()))) {
            throw new IllegalArgumentException("Le type de ce contenant n'est plus present dans le catalogue Projets.");
        }
        return new Contenant(code, view(lot));
    }

    public LotView resume(long lotId, String operator) {
        Lot lot = repo.lot(lotId);
        String actor = DouchageRules.operator(operator);
        if (!lot.operateur().equals(actor)) throw new AccessDeniedException("Ce lot appartient a un autre operateur.");
        if (lot.projet() == null || lot.projet().isBlank()) throw new IllegalArgumentException("Ce lot n'a pas de preparation valide.");
        if (repo.progress(lot.id()) >= lot.quantite()) throw new IllegalArgumentException("Ce lot est deja termine.");
        if ("TERMINE".equals(repo.status(lot.id()))) throw new IllegalArgumentException("Ce lot est deja termine.");
        repo.resumeLot(lot.id());
        return view(repo.lot(lot.id()));
    }

    public LotView markIncomplete(long lotId, String operator) {
        Lot lot = repo.lot(lotId);
        String actor = DouchageRules.operator(operator);
        if (!lot.operateur().equals(actor)) throw new AccessDeniedException("Ce lot appartient a un autre operateur.");
        long count = repo.progress(lot.id());
        if (count >= lot.quantite()) throw new IllegalArgumentException("Un lot complet ne peut pas etre mis en incomplet.");
        if ("TERMINE".equals(repo.status(lot.id()))) throw new IllegalArgumentException("Ce lot est deja termine.");
        repo.markIncomplete(lot.id());
        return view(repo.lot(lot.id()));
    }

    public LotView start(LotRequest request, String operator) {
        String contenant = DouchageRules.contenant(request.numeroContenant());
        if (request.projet() == null || request.projet().isBlank() || request.ligne() == null || request.version() == null
                || request.ligne().length() > 128 || request.version().length() > 128) {
            throw new IllegalArgumentException("Validez le projet, la ligne, la version et la reference avant de doucher.");
        }
        String project = QualityRepository.safe(request.projet().trim());
        String line = request.ligne().trim();
        String version = request.version().trim();
        if (request.quantite() < 1) throw new IllegalArgumentException("Scannez Q suivi de la quantite ou saisissez une quantite positive.");
        Preparation preparation = prepare(request.pnGalia(), operator);
        if (!preparation.types().contains(new LotType(project, line, version))) {
            throw new IllegalArgumentException("Le type choisi ne correspond pas au PN GALIA dans le catalogue.");
        }
        String actor = DouchageRules.operator(operator);
        Reference selected = repo.byChamp(preparation.pnGalia().substring(1, 13))
                .orElseGet(() -> save(null, new ReferenceRequest(preparation.pnGalia(), request.quantite())));
        long referenceId = selected.id();
        Reference ref = active(referenceId);
        if (!ref.pnGalia().equalsIgnoreCase(preparation.pnGalia())) {
            throw new IllegalArgumentException("Le PN de la reference a change. Relancez la preparation du lot.");
        }
        var previous = repo.byContenant(contenant);
        if (previous.isEmpty() && request.repriseLotId() != null) previous = java.util.Optional.of(repo.lot(request.repriseLotId()));
        try {
            if (previous.isPresent()) {
                Lot lot = previous.get();
                if (request.repriseLotId() != null && lot.id() != request.repriseLotId()) {
                    throw new IllegalArgumentException("Le contenant ne correspond pas au lot a reprendre.");
                }
                validateResume(lot, preparation.pnGalia(), actor);
                if (request.repriseLotId() == null) {
                    throw new IllegalArgumentException("Ce numero de contenant existe deja. Relancez la recherche S/M et confirmez la reprise du lot.");
                }
                if (!new LotType(project, line, version).equals(new LotType(lot.projet(), lot.ligne(), lot.version()))) {
                    throw new IllegalArgumentException("Le type choisi ne correspond pas au contenant a reprendre.");
                }
                if (lot.numeroContenant() != null && !lot.numeroContenant().equals(contenant)) {
                    throw new IllegalArgumentException("Ce lot est deja associe a un autre numero de contenant.");
                }
                if (lot.numeroContenant() == null) {
                    repo.attachContenant(lot.id(), contenant);
                    lot = repo.lot(lot.id());
                }
                repo.resumeLot(lot.id());
                return view(lot);
            }
            return view(repo.lot(repo.createLot(ref, request.quantite(), actor, project, line, version, contenant)));
        } catch (DuplicateKeyException duplicate) {
            throw new IllegalArgumentException("Ce numero de contenant vient d'etre utilise par une autre preparation. Relancez la recherche S/M.", duplicate);
        }
    }

    private void validateResume(Lot lot, String pn, String operator) {
        if (!lot.operateur().equals(operator)) throw new AccessDeniedException("Ce contenant appartient a un autre operateur.");
        if (!lot.pnGalia().equalsIgnoreCase(pn)) throw new IllegalArgumentException("Ce contenant appartient a un autre PN GALIA.");
        if (lot.projet() == null || lot.projet().isBlank()) throw new IllegalArgumentException("Ce lot n'a pas de preparation valide.");
        if (repo.progress(lot.id()) >= lot.quantite()) {
            throw new IllegalArgumentException("Ce contenant est deja termine. Son numero ne peut pas etre reutilise pour un nouveau lot.");
        }
    }

    public ScanView scan(ScanRequest request, String operator) {
        Lot lot = repo.lot(request.lotId());
        String actor = DouchageRules.operator(operator);
        if (!lot.operateur().equals(actor)) throw new AccessDeniedException("Ce lot appartient a un autre operateur.");
        if (lot.projet() == null || lot.projet().isBlank()) {
            throw new IllegalArgumentException("Ce lot n'est pas prepare. Validez le projet, la ligne et la version avant de doucher.");
        }
        if ("INCOMPLET".equals(repo.status(lot.id()))) {
            throw new IllegalArgumentException("Ce lot est mis en incomplet. Reprenez-le avant de continuer.");
        }
        active(lot.referenceId());
        String raw = request.scanBrut() == null ? "" : request.scanBrut().trim();
        if (raw.isEmpty() || raw.length() > 512) throw new IllegalArgumentException("Scan vide ou trop long.");
        long count = repo.progress(lot.id());
        var duplicate = repo.duplicate(lot.referenceId(), raw);
        if (duplicate.isPresent()) {
            Scan duplicateScan = duplicate.get();
            Lot previous = repo.lot(duplicateScan.lotId());
            long previousCount = repo.progress(previous.id());
            if (previous.id() != lot.id() && previous.operateur().equals(actor)
                    && previousCount < previous.quantite()
                    && !"TERMINE".equals(repo.status(previous.id()))) {
                return new ScanView(duplicateScan.resultat(), true, count, lot.quantite(),
                        duplicateScan.datePiece(), "DOUBLON : piece deja scannee. Voulez-vous continuer le lot incomplet #" + previous.id() + "?",
                        previous.id(), previous.pnGalia(), previous.quantite(),
                        previousCount, previous.numeroContenant());
            }
            return new ScanView(duplicateScan.resultat(), true, count, lot.quantite(),
                    duplicateScan.datePiece(), "DOUBLON : piece deja scannee pour cette reference, non comptee.",
                    null, null, null, null, null);
        }
        if (count >= lot.quantite()) throw new IllegalArgumentException("Lot termine. Demarrez le lot suivant.");
        String champ = raw.substring(0, Math.min(12, raw.length())).toUpperCase(Locale.ROOT);
        String result;
        if (champ.equalsIgnoreCase(lot.champTravail())) {
            result = "OK";
        } else {
            var otherReference = repo.byChamp(champ);
            result = otherReference.isPresent() && otherReference.get().id() != lot.referenceId()
                    ? "MELANGE" : "NOK";
        }
        var pieceDate = DouchageRules.datePiece(raw);
        repo.insertScan(lot, raw, champ, result, LocalDateTime.now(DouchageRules.ZONE), pieceDate);
        if (result.equals("OK")) count++;
        String message = result.equals("OK") ? "Piece conforme."
                : result.equals("MELANGE")
                        ? "MÉLANGE : cette pièce appartient à une autre référence PN GALIA. Prière d’insérer le TAMPON."
                        : "NOK : reference de la piece incorrecte.";
        if (pieceDate == null) message += " Date piece absente ou invalide.";
        if (count == lot.quantite()) message += " Lot termine.";
        return new ScanView(result, false, count, lot.quantite(), pieceDate, message,
                null, null, null, null, null);
    }

    private Reference active(long id) {
        Reference ref = repo.reference(id, true);
        if (!ref.active()) throw new IllegalArgumentException("Cette reference est archivee.");
        return ref;
    }

    public ValidationLot validation(long id, String operator) {
        Lot lot = repo.lot(id);
        if (!lot.operateur().equals(operator)) throw new AccessDeniedException("Ce lot appartient a un autre operateur.");
        if (lot.projet() == null || lot.projet().isBlank()) {
            throw new IllegalArgumentException("Ce lot n'a pas de preparation valide.");
        }
        repo.reference(lot.referenceId(), true);
        LotView view = view(lot);
        if (view.avancement() != view.quantite()) {
            throw new IllegalArgumentException("Lot incomplet : l'etiquette exige exactement " + view.quantite() + " pieces OK uniques.");
        }
        repo.markComplete(id);
        return new ValidationLot(view, repo.completionDate(id));
    }

    private LotView view(Lot lot) {
        return new LotView(lot.id(), lot.referenceId(), lot.pnGalia(), lot.quantite(), repo.progress(lot.id()),
                lot.operateur(), lot.projet(), lot.ligne(), lot.version(), lot.numeroContenant());
    }
}
