package io.github.pdfstudio.service;

import io.github.pdfstudio.model.PdfDtos.CertifyPdfRequest;
import io.github.pdfstudio.model.PdfDtos.DigitalSignatureInfo;
import jakarta.enterprise.context.ApplicationScoped;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.PDSignature;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.SignatureInterface;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.X509CertificateHolder;
import org.bouncycastle.cert.jcajce.JcaCertStore;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.cms.CMSSignedData;
import org.bouncycastle.cms.CMSSignedDataGenerator;
import org.bouncycastle.cms.SignerInformation;
import org.bouncycastle.cms.SignerInformationStore;
import org.bouncycastle.cms.jcajce.JcaSignerInfoGeneratorBuilder;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;
import org.bouncycastle.util.Store;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Security;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Calendar;
import java.util.Collection;
import java.util.Date;
import java.util.Enumeration;
import java.util.List;

/**
 * Cryptographic PKCS#12 / PAdES detached digital signing and verification powered by Apache PDFBox + BouncyCastle.
 */
@ApplicationScoped
public class PdfSigningService {

    static {
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
            Security.addProvider(new BouncyCastleProvider());
        }
    }

    private record SigningMaterial(PrivateKey privateKey, Certificate[] chain) {}

    public void signPdf(Path sourcePdf, CertifyPdfRequest req, Path destPdf) throws IOException {
        String signer = (req != null && req.signerName() != null && !req.signerName().isBlank())
                ? req.signerName().trim()
                : "PDF Forge Workspace";
        String reason = (req != null && req.reason() != null && !req.reason().isBlank())
                ? req.reason().trim()
                : "Document Integrity Certification";
        String location = (req != null && req.location() != null && !req.location().isBlank())
                ? req.location().trim()
                : "Self-Hosted PDF Forge";

        SigningMaterial material = (req != null && req.p12Base64() != null && !req.p12Base64().isBlank())
                ? loadPkcs12(req.p12Base64(), req.password())
                : generateWorkspaceCertificate(signer);

        try (PDDocument doc = PDDocument.load(sourcePdf.toFile());
             OutputStream out = Files.newOutputStream(destPdf)) {
            PDSignature sig = new PDSignature();
            sig.setFilter(PDSignature.FILTER_ADOBE_PPKLITE);
            sig.setSubFilter(PDSignature.SUBFILTER_ADBE_PKCS7_DETACHED);
            sig.setName(signer);
            sig.setReason(reason);
            sig.setLocation(location);
            sig.setSignDate(Calendar.getInstance());

            SignatureInterface signerInterface = content -> buildDetachedCms(content, material);
            doc.addSignature(sig, signerInterface);
            doc.saveIncremental(out);
        }
    }

    @SuppressWarnings("unchecked")
    public List<DigitalSignatureInfo> verifySignatures(Path pdfPath) throws IOException {
        List<DigitalSignatureInfo> out = new ArrayList<>();
        try (PDDocument doc = PDDocument.load(pdfPath.toFile())) {
            List<PDSignature> sigs = doc.getSignatureDictionaries();
            if (sigs == null || sigs.isEmpty()) {
                return out;
            }
            byte[] pdfBytes = Files.readAllBytes(pdfPath);
            int idx = 1;
            for (PDSignature sig : sigs) {
                String fieldName = "Signature " + idx++;
                String signerName = sig.getName() != null ? sig.getName() : "Unknown";
                String reason = sig.getReason() != null ? sig.getReason() : "";
                String location = sig.getLocation() != null ? sig.getLocation() : "";
                String signDate = sig.getSignDate() != null ? sig.getSignDate().toInstant().toString() : "";
                boolean verified = false;
                boolean selfSigned = true;

                try {
                    byte[] cmsBytes = sig.getContents(pdfBytes);
                    byte[] signedContent = sig.getSignedContent(pdfBytes);
                    CMSSignedData cms = new CMSSignedData(
                            new org.bouncycastle.cms.CMSProcessableByteArray(signedContent),
                            new ByteArrayInputStream(cmsBytes)
                    );
                    Store<X509CertificateHolder> certStore = cms.getCertificates();
                    SignerInformationStore signerInfos = cms.getSignerInfos();
                    for (SignerInformation si : signerInfos.getSigners()) {
                        Collection<X509CertificateHolder> matches = certStore.getMatches(si.getSID());
                        if (!matches.isEmpty()) {
                            X509CertificateHolder holder = matches.iterator().next();
                            X509Certificate cert = new JcaX509CertificateConverter()
                                    .setProvider(BouncyCastleProvider.PROVIDER_NAME)
                                    .getCertificate(holder);
                            verified = si.verify(new JcaSimpleSignerInfoVerifierBuilder()
                                    .setProvider(BouncyCastleProvider.PROVIDER_NAME)
                                    .build(cert));
                            selfSigned = cert.getIssuerX500Principal().equals(cert.getSubjectX500Principal());
                            if ((sig.getName() == null || sig.getName().isBlank()) && cert.getSubjectX500Principal() != null) {
                                signerName = cert.getSubjectX500Principal().getName();
                            }
                            break;
                        }
                    }
                } catch (Exception ignored) {
                    verified = false;
                }
                out.add(new DigitalSignatureInfo(fieldName, signerName, reason, location, signDate, verified, selfSigned));
            }
        }
        return out;
    }

    private static byte[] buildDetachedCms(InputStream content, SigningMaterial material) throws IOException {
        try {
            byte[] data = content.readAllBytes();
            X509Certificate leaf = (X509Certificate) material.chain()[0];
            CMSSignedDataGenerator gen = new CMSSignedDataGenerator();
            ContentSigner sha256Signer = new JcaContentSignerBuilder("SHA256withRSA")
                    .setProvider(BouncyCastleProvider.PROVIDER_NAME)
                    .build(material.privateKey());
            gen.addSignerInfoGenerator(
                    new JcaSignerInfoGeneratorBuilder(
                            new JcaDigestCalculatorProviderBuilder()
                                    .setProvider(BouncyCastleProvider.PROVIDER_NAME)
                                    .build()
                    ).build(sha256Signer, leaf)
            );
            gen.addCertificates(new JcaCertStore(Arrays.asList(material.chain())));
            CMSSignedData signed = gen.generate(new org.bouncycastle.cms.CMSProcessableByteArray(data), false);
            return signed.getEncoded();
        } catch (Exception e) {
            throw new IOException("Failed to compute CMS digital signature: " + e.getMessage(), e);
        }
    }

    private static SigningMaterial loadPkcs12(String p12Base64, String password) throws IOException {
        try {
            String clean = p12Base64.contains(",") ? p12Base64.substring(p12Base64.indexOf(',') + 1) : p12Base64;
            byte[] raw = Base64.getDecoder().decode(clean.trim());
            char[] pwd = password != null ? password.toCharArray() : new char[0];
            KeyStore ks = KeyStore.getInstance("PKCS12");
            ks.load(new ByteArrayInputStream(raw), pwd);
            Enumeration<String> aliases = ks.aliases();
            while (aliases.hasMoreElements()) {
                String alias = aliases.nextElement();
                if (ks.isKeyEntry(alias)) {
                    PrivateKey pk = (PrivateKey) ks.getKey(alias, pwd);
                    Certificate[] chain = ks.getCertificateChain(alias);
                    if (chain == null || chain.length == 0) {
                        chain = new Certificate[]{ks.getCertificate(alias)};
                    }
                    return new SigningMaterial(pk, chain);
                }
            }
            throw new IllegalArgumentException("PKCS#12 keystore contains no private key entry");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid PKCS#12 file or wrong passphrase: " + e.getMessage());
        }
    }

    private static SigningMaterial generateWorkspaceCertificate(String commonName) throws IOException {
        try {
            KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
            kpg.initialize(2048, new SecureRandom());
            KeyPair kp = kpg.generateKeyPair();

            String safeCn = commonName.replaceAll("[,=+<>#;\"\\\\]", " ").trim();
            X500Name dn = new X500Name("CN=" + (safeCn.isEmpty() ? "PDF Forge" : safeCn) + ", O=PDF Forge, C=US");
            Instant now = Instant.now();
            JcaX509v3CertificateBuilder certBuilder = new JcaX509v3CertificateBuilder(
                    dn,
                    BigInteger.valueOf(now.toEpochMilli()),
                    Date.from(now.minus(1, ChronoUnit.MINUTES)),
                    Date.from(now.plus(365, ChronoUnit.DAYS)),
                    dn,
                    kp.getPublic()
            );
            ContentSigner signer = new JcaContentSignerBuilder("SHA256withRSA")
                    .setProvider(BouncyCastleProvider.PROVIDER_NAME)
                    .build(kp.getPrivate());
            X509Certificate cert = new JcaX509CertificateConverter()
                    .setProvider(BouncyCastleProvider.PROVIDER_NAME)
                    .getCertificate(certBuilder.build(signer));
            return new SigningMaterial(kp.getPrivate(), new Certificate[]{cert});
        } catch (Exception e) {
            throw new IOException("Failed to generate workspace X.509 certificate: " + e.getMessage(), e);
        }
    }
}
